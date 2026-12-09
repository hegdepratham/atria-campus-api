const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('./server');
const Student = require('./models/Student');

async function request(baseUrl, path, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, body: json };
}

async function run() {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const results = [];
  const check = (name, fn) =>
    fn()
      .then(() => results.push({ name, status: 'PASS' }))
      .catch((err) => {
        results.push({ name, status: 'FAIL', error: err.message });
        throw err;
      });

  let token = '';
  let refreshToken = '';
  let studentId = '';

  try {
    await check('B1/B6: GET /health returns 200 + Helmet headers', async () => {
      const res = await request(baseUrl, '/health');
      assert.strictEqual(res.status, 200);
      assert.deepStrictEqual(res.body, { status: 'ok' });
      assert.ok(res.headers.get('x-content-type-options'), 'Helmet header missing');
    });

    await check('B5: POST /api/auth/register creates user & returns JWT', async () => {
      const res = await request(baseUrl, '/api/auth/register', {
        method: 'POST',
        body: { name: 'Meera Admin', email: 'meera@atria.edu', password: 'password123' },
      });
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.ok(res.body.token);
      assert.ok(res.body.refreshToken);
    });

    await check('B5: POST /api/auth/login verifies credentials & returns JWT', async () => {
      const res = await request(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'meera@atria.edu', password: 'password123' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      token = res.body.token;
      refreshToken = res.body.refreshToken;
      assert.ok(token);
    });

    await check('B5: POST /api/auth/refresh issues new JWT', async () => {
      const res = await request(baseUrl, '/api/auth/refresh', {
        method: 'POST',
        body: { refreshToken },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(res.body.token);
    });

    await check('B5: Unauthenticated POST /api/students is rejected (401)', async () => {
      const res = await request(baseUrl, '/api/students', {
        method: 'POST',
        body: { name: 'Unauthorized' },
      });
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
    });

    await check('B3/F6: Authenticated POST /api/students creates record in MongoDB', async () => {
      const res = await request(baseUrl, '/api/students', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: {
          name: 'Meera',
          rollNumber: '1AT22IS001',
          email: 'meera.student@atria.edu',
          marks: [{ subject: 'DBMS', score: 92 }],
        },
      });
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      studentId = res.body.data._id;

      const dbRecord = await Student.findById(studentId);
      assert.ok(dbRecord, 'Record not found in MongoDB');
      assert.strictEqual(dbRecord.name, 'Meera');
    });

    await check('B4: GET /api/students supports pagination, search & sort', async () => {
      const res = await request(baseUrl, '/api/students?page=1&limit=5&search=Meera&sort=-marks');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.total, 1);
      assert.strictEqual(res.body.page, 1);
      assert.strictEqual(res.body.limit, 5);
      assert.strictEqual(res.body.totalPages, 1);
      assert.strictEqual(res.body.data[0].name, 'Meera');
    });

    await check('B3/F6: PATCH /api/students/:id updates record in MongoDB', async () => {
      const res = await request(baseUrl, `/api/students/${studentId}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: { name: 'Meera R' },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.name, 'Meera R');
      const dbRecord = await Student.findById(studentId);
      assert.strictEqual(dbRecord.name, 'Meera R');
    });

    await check('B3: PUT /api/students/:id replaces record in MongoDB', async () => {
      const res = await request(baseUrl, `/api/students/${studentId}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
        body: {
          name: 'Meera Rao',
          rollNumber: '1AT22IS001',
          email: 'meera.student@atria.edu',
          marks: [{ subject: 'DBMS', score: 95 }],
        },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.name, 'Meera Rao');
    });

    await check('B3/F6: DELETE /api/students/:id removes record from MongoDB (204)', async () => {
      const res = await request(baseUrl, `/api/students/${studentId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.strictEqual(res.status, 204);
      const dbRecord = await Student.findById(studentId);
      assert.strictEqual(dbRecord, null);
    });

    await check('Classes/Timetable/Attendance: POST /api/classes & attendance persistence', async () => {
      const sRes = await request(baseUrl, '/api/students', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: { name: 'Student 1', rollNumber: '1AT22IS010', email: 's1@atria.edu' },
      });
      assert.strictEqual(sRes.status, 201);
      const s1Id = sRes.body.data._id;

      const cRes = await request(baseUrl, '/api/classes', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: {
          title: 'Class 1 - Batch A',
          subject: 'Subject 1',
          lecturer: 'Prof. Ananya',
          dayOfWeek: 'Monday',
          startTime: '09:00',
          endTime: '10:00',
          room: 'Room 304',
          students: [s1Id],
        },
      });
      assert.strictEqual(cRes.status, 201);
      assert.strictEqual(cRes.body.data.students.length, 1);
      const classId = cRes.body.data._id;

      const aRes = await request(baseUrl, `/api/classes/${classId}/attendance`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: {
          date: '2026-12-09',
          records: [{ student: s1Id, status: 'present' }],
        },
      });
      assert.strictEqual(aRes.status, 200);
      assert.strictEqual(aRes.body.data.attendance.length, 1);
      assert.strictEqual(aRes.body.data.attendance[0].records[0].status, 'present');
    });

    console.log(JSON.stringify(results, null, 2));
  } finally {
    server.close();
    await mongoose.disconnect();
    await mongod.stop();
  }
}

run().catch((err) => {
  console.error('E2E Test Failed:', err);
  process.exit(1);
});
