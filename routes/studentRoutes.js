const express = require('express');
const { body, param, validationResult } = require('express-validator');
const Student = require('../models/Student');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();

// Helper to check express-validator results and return 400 if invalid
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: errors.array()[0].msg,
      errors: errors.array(),
    });
  }
  next();
};

const idValidation = [
  param('id').isMongoId().withMessage('Invalid student ID format'),
];

const createStudentValidation = [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('rollNumber').optional().trim().notEmpty().withMessage('Roll number cannot be empty'),
  body('email').optional().isEmail().withMessage('Valid email is required'),
  body('marks').optional().isArray().withMessage('Marks must be an array'),
  body('marks.*.subject').optional().notEmpty().withMessage('Each mark must have a subject'),
  body('marks.*.score')
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('Score must be between 0 and 100'),
];

const updateStudentValidation = [
  body('name').optional().trim().notEmpty().withMessage('Name cannot be empty'),
  body('rollNumber').optional().trim().notEmpty().withMessage('Roll number cannot be empty'),
  body('email').optional().isEmail().withMessage('Valid email is required'),
  body('marks').optional().isArray().withMessage('Marks must be an array'),
  body('marks.*.subject').optional().notEmpty().withMessage('Each mark must have a subject'),
  body('marks.*.score')
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage('Score must be between 0 and 100'),
];

// 1. GET /api/students - Fetch all students with pagination, search & sort
router.get('/', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const search = (req.query.search || '').trim();
    const sortParam = (req.query.sort || '-enrolledAt').trim();

    const filter = {};
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.name = { $regex: escaped, $options: 'i' };
    }

    // Map ?sort=marks or ?sort=-marks to marks.score; allow other safe fields
    let sortOption = '-enrolledAt';
    if (sortParam === 'marks') {
      sortOption = 'marks.score';
    } else if (sortParam === '-marks') {
      sortOption = '-marks.score';
    } else if (['name', '-name', 'rollNumber', '-rollNumber', 'enrolledAt', '-enrolledAt'].includes(sortParam)) {
      sortOption = sortParam;
    }

    const total = await Student.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const students = await Student.find(filter)
      .sort(sortOption)
      .skip((page - 1) * limit)
      .limit(limit);

    res.status(200).json({
      success: true,
      data: students,
      total,
      page,
      limit,
      totalPages,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2. GET /api/students/:id - Fetch one student
router.get('/:id', idValidation, handleValidationErrors, async (req, res) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }
    res.status(200).json({ success: true, data: student });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 3. POST /api/students - Create a new student (protected)
router.post('/', authMiddleware, createStudentValidation, handleValidationErrors, async (req, res) => {
  try {
    const student = await Student.create(req.body);
    res.status(201).json({ success: true, data: student });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'A student with that rollNumber or email already exists',
      });
    }
    res.status(400).json({ success: false, message: err.message });
  }
});

// 4. PUT /api/students/:id - Full update (protected)
router.put(
  '/:id',
  authMiddleware,
  [...idValidation, ...createStudentValidation],
  handleValidationErrors,
  async (req, res) => {
    try {
      const student = await Student.findByIdAndUpdate(req.params.id, req.body, {
        new: true,
        runValidators: true,
        overwrite: true,
      });
      if (!student) {
        return res.status(404).json({ success: false, message: 'Student not found' });
      }
      res.status(200).json({ success: true, data: student });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
);

// 5. PATCH /api/students/:id - Partial update (protected)
router.patch(
  '/:id',
  authMiddleware,
  [...idValidation, ...updateStudentValidation],
  handleValidationErrors,
  async (req, res) => {
    try {
      const student = await Student.findByIdAndUpdate(req.params.id, req.body, {
        new: true,
        runValidators: true,
      });
      if (!student) {
        return res.status(404).json({ success: false, message: 'Student not found' });
      }
      res.status(200).json({ success: true, data: student });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
);

// 6. DELETE /api/students/:id - Remove a student (protected)
router.delete('/:id', authMiddleware, idValidation, handleValidationErrors, async (req, res) => {
  try {
    const student = await Student.findByIdAndDelete(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
