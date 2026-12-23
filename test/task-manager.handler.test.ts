import 'reflect-metadata';
import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import { handler } from '../src/task-manager/infrastructure/bootstrap/App';
import { getAppContext } from '../src/task-manager/infrastructure/bootstrap/helpers/AppContextHelper';
import {
  EXISTING_TASK,
  FakeTaskRepository,
  captureLogs,
  installFakeTaskRepository,
  silenceLogger,
} from './support/fake-task-repository';

/** Evento tal como lo construye la plantilla VTL de TemplateLambdaIntegration. */
const vtlEvent = (action: string, pathParameters: Record<string, string> = {}, body: unknown = {}) => ({
  action,
  body,
  pathParameters,
  queryStringParameters: {},
  headers: { 'Content-Type': 'application/json' },
});

const invoke = (event: object): Promise<any> => handler(event, { awsRequestId: 'test-request' });

const captureError = async (event: object): Promise<unknown> => {
  try {
    await invoke(event);
  } catch (error) {
    return error;
  }
  return assert.fail('La invocación debía fallar');
};

/** Lambda expone `error.message` como `errorMessage`; es lo que evalúa API Gateway. */
const invokeAndParseError = async (event: object, httpStatus: number): Promise<any> => {
  const error = await captureError(event);
  assert.ok(error instanceof Error, 'Lambda solo serializa bien instancias de Error');
  assert.ok(error.message.startsWith(`{"httpStatus":${httpStatus},`), `Mensaje inesperado: ${error.message}`);
  assert.ok(!error.message.includes('\n'), 'El mensaje debe ocupar una sola línea');
  const envelope = JSON.parse(error.message);
  assert.deepEqual(Object.keys(envelope), ['httpStatus', 'code', 'message', 'details']);
  return envelope;
};

describe('handler de task-manager con eventos VTL', () => {
  let repository: FakeTaskRepository;

  before(async () => {
    silenceLogger();
    repository = installFakeTaskRepository(await getAppContext());
  });

  beforeEach(() => {
    repository.calls.length = 0;
    repository.failWith(null);
  });

  it('GET /tasks/{id} recibe el id', async () => {
    const response = await invoke(vtlEvent('getTask', { id: 'task-1' }));
    assert.deepEqual(response, { payload: EXISTING_TASK });
    assert.deepEqual(repository.calls, [{ method: 'getTask', id: 'task-1' }]);
  });

  it('PUT /tasks/{id} recibe el id', async () => {
    const response = await invoke(vtlEvent('updateTask', { id: 'task-1' }, { title: 'Nuevo' }));
    assert.equal(response.payload.title, 'Nuevo');
    assert.equal(repository.calls[0].id, 'task-1');
  });

  it('DELETE /tasks/{id} recibe el id', async () => {
    const response = await invoke(vtlEvent('deleteTask', { id: 'task-1' }));
    assert.equal(response.payload.success, true);
    assert.deepEqual(repository.calls, [{ method: 'deleteTask', id: 'task-1' }]);
  });

  it('PUT solo actualiza title, description y status', async () => {
    const body = {
      taskId: 'otra-tarea',
      createdAt: '1999-01-01T00:00:00.000Z',
      extra: true,
      title: 'Nuevo',
      description: 'Nueva descripción',
      status: 'COMPLETED',
    };
    const { payload } = await invoke(vtlEvent('updateTask', { id: 'task-1' }, body));
    assert.deepEqual(Object.keys(repository.calls[0].updates ?? {}).sort(), [
      'description',
      'status',
      'title',
      'updatedAt',
    ]);
    assert.equal(payload.taskId, EXISTING_TASK.taskId);
    assert.equal(payload.createdAt, EXISTING_TASK.createdAt);
    assert.equal(payload.status, 'COMPLETED');
  });

  for (const action of ['getTask', 'updateTask', 'deleteTask']) {
    it(`${action} de una tarea inexistente lanza 404`, async () => {
      const envelope = await invokeAndParseError(vtlEvent(action, { id: 'no-existe' }, { title: 'x' }), 404);
      assert.equal(envelope.code, 'ECORE-0012');
      assert.match(envelope.message, /no-existe/);
      assert.equal(envelope.details.length, 1);
    });

    it(`${action} sin id lanza 400 y no llega al repositorio`, async () => {
      const envelope = await invokeAndParseError(vtlEvent(action), 400);
      assert.equal(envelope.code, 'ECORE-0002');
      assert.deepEqual(repository.calls, []);
    });

    it(`${action} no filtra detalles internos en un 500`, async () => {
      repository.failWith(new Error('Requested resource not found: Table arn:aws:interna'));
      const envelope = await invokeAndParseError(vtlEvent(action, { id: 'task-1' }, { title: 'x' }), 500);
      assert.equal(envelope.code, 'ECORE-0004');
      assert.deepEqual(envelope.details, []);
      assert.doesNotMatch(JSON.stringify(envelope), /arn:aws:interna/);
    });
  }

  for (const [description, body] of [
    ['vacío', {}],
    ['sin campos editables', { taskId: 'x', createdAt: 'x' }],
    ['con título vacío', { title: '  ' }],
    ['con título no textual', { title: 5 }],
    ['con descripción no textual', { title: 'ok', description: null }],
    ['con estado desconocido', { status: 'ARCHIVED' }],
  ] as const) {
    it(`PUT con body ${description} lanza 400 y no llega al repositorio`, async () => {
      const envelope = await invokeAndParseError(vtlEvent('updateTask', { id: 'task-1' }, body), 400);
      assert.equal(envelope.code, 'ECORE-0002');
      assert.deepEqual(repository.calls, []);
    });
  }

  for (const status of ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']) {
    it(`PUT acepta el estado ${status}`, async () => {
      const { payload } = await invoke(vtlEvent('updateTask', { id: 'task-1' }, { status }));
      assert.equal(payload.status, status);
    });
  }

  it('los logs no incluyen cabeceras, body ni datos adjuntos al error', async () => {
    const lines = captureLogs();
    const invokeAll = async () => {
      for (const action of ['createTask', 'getTasks', 'getTask', 'updateTask', 'deleteTask', 'noExiste']) {
        const event = vtlEvent(action, { id: 'task-1' }, { title: 'PRIVADO-titulo', description: 'PRIVADO-texto' });
        Object.assign(event.headers, { Authorization: 'PRIVADO-token', 'x-api-key': 'PRIVADO-clave' });
        await invoke(event).catch(() => undefined);
      }
    };
    try {
      await invokeAll();
      const failure = Object.assign(new Error('fallo de red'), { config: { headers: 'PRIVADO-adjunto' } });
      Object.defineProperty(failure, '$response', { value: 'PRIVADO-oculto', enumerable: false });
      repository.failWith(failure);
      await invokeAll();
    } finally {
      silenceLogger();
    }
    const output = lines.join('');
    assert.doesNotMatch(output, /PRIVADO/);
    assert.match(output, /TaskController:getTask - ID: task-1/);
    assert.match(output, /fallo de red/);
  });

  it('POST /tasks sin título lanza 400', async () => {
    const envelope = await invokeAndParseError(vtlEvent('createTask'), 400);
    assert.equal(envelope.code, 'ECORE-0002');
    assert.match(envelope.message, /título/);
  });

  it('una acción desconocida lanza 400', async () => {
    const envelope = await invokeAndParseError(vtlEvent('noExiste'), 400);
    assert.equal(envelope.code, 'ECORE-0003');
  });
});
