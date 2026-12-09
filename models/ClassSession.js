const mongoose = require('mongoose');

const attendanceRecordSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
    },
    status: {
      type: String,
      enum: ['present', 'absent'],
      default: 'present',
    },
  },
  { _id: false }
);

const attendanceDaySchema = new mongoose.Schema(
  {
    date: {
      type: String,
      required: true, // YYYY-MM-DD
    },
    records: {
      type: [attendanceRecordSchema],
      default: [],
    },
  },
  { _id: false }
);

const classSessionSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Class title is required'],
      trim: true,
    },
    subject: {
      type: String,
      required: [true, 'Subject is required'],
      trim: true,
    },
    lecturer: {
      type: String,
      required: [true, 'Lecturer name is required'],
      trim: true,
    },
    dayOfWeek: {
      type: String,
      enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      required: [true, 'Day of week is required'],
    },
    startTime: {
      type: String,
      required: [true, 'Start time is required'],
    },
    endTime: {
      type: String,
      required: [true, 'End time is required'],
    },
    room: {
      type: String,
      trim: true,
      default: '',
    },
    students: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student',
      },
    ],
    attendance: {
      type: [attendanceDaySchema],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ClassSession', classSessionSchema);
