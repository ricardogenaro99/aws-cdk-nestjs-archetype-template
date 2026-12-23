import { INestApplicationContext } from '@nestjs/common';
import { CustomLoggerSupport } from '../../src/common/application/supports';
import { Task } from '../../src/task-manager/domain/model/Task';
import { TaskRepository } from '../../src/task-manager/domain/repository/TaskRepository';

export const EXISTING_TASK: Task = {
  taskId: 'task-1',
  title: 'Original',
  description: 'Descripción original',
  status: 'PENDING',
  createdAt: '2026-01-01T00:00:00.000Z',
};

export interface RepositoryCall {
  method: keyof TaskRepository;
  id?: string;
  updates?: Partial<Task>;
}

export interface FakeTaskRepository {
  calls: RepositoryCall[];
  failWith: (error: Error | null) => void;
}

const originalFormatLog = CustomLoggerSupport.prototype.formatLog;

/** Acumula lo que el logger habría escrito, ya formateado. */
export const captureLogs = (): string[] => {
  const lines: string[] = [];
  CustomLoggerSupport.prototype.formatLog = function (...args) {
    lines.push(originalFormatLog.apply(this, args));
    return '';
  };
  return lines;
};

/** El logger de la aplicación escribe en stdout y ensucia el reporte de los tests. */
export const silenceLogger = (): void => {
  CustomLoggerSupport.prototype.formatLog = () => '';
};

/**
 * Sustituye los métodos del repositorio real ya resuelto por Nest, de modo que el resto
 * del grafo (controlador, servicios y middlewares) es el de producción y no se llama a AWS.
 */
export const installFakeTaskRepository = (context: INestApplicationContext): FakeTaskRepository => {
  const calls: RepositoryCall[] = [];
  let failure: Error | null = null;

  const register = (call: RepositoryCall): void => {
    calls.push(call);
    if (failure) {
      throw failure;
    }
  };
  const find = (id: string): Task | null => (id === EXISTING_TASK.taskId ? { ...EXISTING_TASK } : null);

  const fake: TaskRepository = {
    createTask: async (task) => {
      register({ method: 'createTask', id: task.taskId });
      return task;
    },
    getTasks: async () => {
      register({ method: 'getTasks' });
      return [{ ...EXISTING_TASK }];
    },
    getTask: async (id) => {
      register({ method: 'getTask', id });
      return find(id);
    },
    updateTask: async (id, updates) => {
      register({ method: 'updateTask', id, updates });
      const task = find(id);
      return task ? { ...task, ...updates } : null;
    },
    deleteTask: async (id) => {
      register({ method: 'deleteTask', id });
      return find(id) !== null;
    },
  };

  Object.assign(context.get('TaskRepository', { strict: false }), fake);

  return {
    calls,
    failWith: (error) => {
      failure = error;
    },
  };
};
