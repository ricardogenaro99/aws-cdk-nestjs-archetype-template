import 'reflect-metadata';
import assert from 'node:assert/strict';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import express from 'express';
import { cleanup, initialize, path, router } from '../server-local/modules/task-manager.local';
import { FakeTaskRepository, installFakeTaskRepository, silenceLogger } from './support/fake-task-repository';

describe('servidor local de task-manager', () => {
  let repository: FakeTaskRepository;
  let server: Server;
  let baseUrl: string;

  const request = async (method: string, route: string, body?: object) => {
    const response = await fetch(`${baseUrl}${route}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as any };
  };

  before(async () => {
    silenceLogger();
    console.log = () => undefined;
    console.error = () => undefined;
    repository = installFakeTaskRepository(await initialize());
    server = express().use(express.json()).use(path, router).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`;
  });

  beforeEach(() => repository.failWith(null));

  after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await cleanup();
  });

  it('obtiene el id desde params', async () => {
    const { status, body } = await request('GET', '/task-1');
    assert.equal(status, 200);
    assert.equal(body.payload.taskId, 'task-1');
  });

  it('responde 404 con el sobre de error', async () => {
    const { status, body } = await request('DELETE', '/no-existe');
    assert.equal(status, 404);
    assert.equal(body.code, 'ECORE-0012');
  });

  it('responde 400 si el título falta, con y sin body', async () => {
    assert.equal((await request('POST', '', {})).status, 400);
    assert.equal((await request('POST', '')).status, 400);
  });

  it('responde 500 sin filtrar el mensaje interno', async () => {
    repository.failWith(new Error('secreto'));
    const { status, body } = await request('GET', '/task-1');
    assert.equal(status, 500);
    assert.doesNotMatch(JSON.stringify(body), /secreto/);
  });
});
