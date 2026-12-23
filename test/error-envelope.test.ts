import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import CustomException from '../src/common/application/exception/CustomException';
import { BusinessException } from '../src/common/core/business.exception';
import { buildErrorEnvelope, toLambdaError } from '../src/common/core/error-envelope';
import { ValidationException } from '../src/common/core/validation.exception';
import { silenceLogger } from './support/fake-task-repository';

const UNHANDLED = { httpStatus: 500, code: 'ECORE-0004', message: 'Unhandled Exception', details: [] };

describe('buildErrorEnvelope', () => {
  before(silenceLogger);

  it('mapea BusinessException a 422', () => {
    assert.deepEqual(buildErrorEnvelope(new BusinessException('B-1', 'Regla incumplida')), {
      httpStatus: 422,
      code: 'B-1',
      message: 'Regla incumplida',
      details: [],
    });
  });

  it('mapea ValidationException a 400 sin arrastrar el logger', () => {
    assert.deepEqual(buildErrorEnvelope(new ValidationException('V-1', ['Falta a', 'Falta b'])), {
      httpStatus: 400,
      code: 'V-1',
      message: 'Falta a; Falta b',
      details: ['Falta a', 'Falta b'],
    });
  });

  it('respeta el httpStatus propio cuando es válido', () => {
    const error = new CustomException({ code: 'C-1', message: 'Sin acceso', httpStatus: 403, details: ['rol'] });
    assert.deepEqual(buildErrorEnvelope(error), {
      httpStatus: 403,
      code: 'C-1',
      message: 'Sin acceso',
      details: ['rol'],
    });
  });

  for (const httpStatus of [200, 409, 999, NaN, '404']) {
    it(`responde 500 si el httpStatus propio no es válido (${typeof httpStatus} ${httpStatus})`, () => {
      const error = new CustomException({ code: 'C-1', message: 'x', httpStatus: httpStatus as number });
      assert.equal(buildErrorEnvelope(error).httpStatus, 500);
    });
  }

  it('en un 500 controlado conserva el mensaje y omite details', () => {
    const error = new CustomException({ code: 'C-1', message: 'No se pudo', httpStatus: 500, details: ['interno'] });
    assert.deepEqual(buildErrorEnvelope(error), {
      httpStatus: 500,
      code: 'C-1',
      message: 'No se pudo',
      details: [],
    });
  });

  for (const error of [new Error('secreto'), 'secreto', { message: 'secreto' }, null, undefined]) {
    it(`oculta un error no controlado (${Object.prototype.toString.call(error)})`, () => {
      assert.deepEqual(buildErrorEnvelope(error), UNHANDLED);
    });
  }

  it('toLambdaError genera una sola línea aunque el mensaje tenga saltos', () => {
    const error = toLambdaError(new BusinessException('B-1', 'línea 1\nlínea 2 "con comillas"'));
    assert.ok(error instanceof Error);
    assert.ok(error.message.startsWith('{"httpStatus":422,'));
    assert.ok(!error.message.includes('\n'));
    assert.equal(JSON.parse(error.message).message, 'línea 1\nlínea 2 "con comillas"');
  });
});
