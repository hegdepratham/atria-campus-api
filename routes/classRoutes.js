const express = require('express');
const { body, param, validationResult } = require('express-validator');
const ClassSession = require('../models/ClassSession');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();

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

const classValidation = [
  body('title').trim().notEmpty().withMessage('Class title is required'),
  body('subject').trim().notEmpty().withMessage('Subject is required'),
  body('lecturer').trim().notEmpty().withMessage('Lecturer is required'),
  body('dayOfWeek')
    .isIn(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'])
    .withMessage('Valid dayOfWeek is required'),
  body('startTime').trim().notEmpty().withMessage('Start time is required'),
  body('endTime').trim().notEmpty().withMessage('End time is required'),
  body('students').optional().isArray().withMessage('students must be an array'),
];

// GET /api/classes - List all class sessions with populated students
router.get('/', async (req, res) => {
  try {
    const classes = await ClassSession.find()
      .populate('students', 'name rollNumber email marks isActive')
      .sort({ dayOfWeek: 1, startTime: 1 });
    res.status(200).json({ success: true, data: classes });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/classes - Create a class session (protected)
router.post('/', authMiddleware, classValidation, handleValidationErrors, async (req, res) => {
  try {
    const created = await ClassSession.create(req.body);
    const populated = await created.populate('students', 'name rollNumber email marks isActive');
    res.status(201).json({ success: true, data: populated });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// PATCH /api/classes/:id - Update class details or student roster (protected)
router.patch(
  '/:id',
  authMiddleware,
  [param('id').isMongoId().withMessage('Invalid class ID')],
  handleValidationErrors,
  async (req, res) => {
    try {
      const updated = await ClassSession.findByIdAndUpdate(req.params.id, req.body, {
        returnDocument: 'after',
        runValidators: true,
      }).populate('students', 'name rollNumber email marks isActive');

      if (!updated) {
        return res.status(404).json({ success: false, message: 'Class not found' });
      }
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
);

// DELETE /api/classes/:id - Remove a class (protected)
router.delete(
  '/:id',
  authMiddleware,
  [param('id').isMongoId().withMessage('Invalid class ID')],
  handleValidationErrors,
  async (req, res) => {
    try {
      const deleted = await ClassSession.findByIdAndDelete(req.params.id);
      if (!deleted) {
        return res.status(404).json({ success: false, message: 'Class not found' });
      }
      res.status(204).send();
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  }
);

// POST /api/classes/:id/attendance - Save attendance for a specific date (protected)
router.post(
  '/:id/attendance',
  authMiddleware,
  [
    param('id').isMongoId().withMessage('Invalid class ID'),
    body('date').trim().notEmpty().withMessage('Date (YYYY-MM-DD) is required'),
    body('records').isArray().withMessage('Attendance records array is required'),
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      const { date, records } = req.body;
      const cls = await ClassSession.findById(req.params.id);
      if (!cls) {
        return res.status(404).json({ success: false, message: 'Class not found' });
      }

      const normalized = records.map((r) => ({
        student: r.student,
        status: r.status === 'absent' ? 'absent' : 'present',
      }));

      const existingIdx = cls.attendance.findIndex((a) => a.date === date);
      if (existingIdx >= 0) {
        cls.attendance[existingIdx].records = normalized;
      } else {
        cls.attendance.push({ date, records: normalized });
      }

      await cls.save();
      const populated = await cls.populate('students', 'name rollNumber email marks isActive');
      res.status(200).json({ success: true, data: populated });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
);

module.exports = router;
