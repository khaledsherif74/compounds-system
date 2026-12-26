const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Joi = require('joi');
const validate = require('../src/middlewares/validate.middleware');

const serve = async () => {
  const app = express();
  app.get(
    '/list',
    validate({
      query: Joi.object({
        page: Joi.number().integer().min(1).default(1),
        limit: Joi.number().integer().min(1).max(100).default(20),
        on: Joi.boolean(),
      }),
    }),
    (req, res) => res.json(req.query),
  );
  // eslint-disable-next-line no-unused-vars -- Express needs 4 args for an error handler
  app.use((err, req, res, _next) =>
    res.status(err.statusCode ?? 500).json({ message: err.message }),
  );
  const server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { get: path => fetch(base + path), close: () => server.close() };
};

test('validate() checks query strings under Express 5 and hands on the checked values', async () => {
  const s = await serve();
  try {
    assert.equal((await s.get('/list?limit=101')).status, 400);
    assert.equal((await s.get('/list?limit=abc')).status, 400);
    assert.equal((await s.get('/list?evil=1')).status, 400);
    const ok = await s.get('/list?limit=5&on=false');
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { page: 1, limit: 5, on: false });
  } finally {
    s.close();
  }
});
