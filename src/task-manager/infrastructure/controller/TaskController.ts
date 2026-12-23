import { Controller } from '@nestjs/common';
import { Logger } from '../../../common/Logger';
import { RequestDto } from '../../../common/application/dto/RequestDto';
import { TaskService } from '../../application/TaskService';
import { TaskValidation } from '../../application/validation/TaskValidation';
import { CreateTaskRequest } from '../../application/dto/request/CreateTaskRequest';
import { UpdateTaskRequest } from '../../application/dto/request/UpdateTaskRequest';
import { EXCEPTION_CONSTANT } from '../../../common/core/exceptions.constant';
import { ValidationException } from '../../../common/core/validation.exception';

/**
 * En Lambda `path` trae los pathParameters; en Express `path` es la URL (string) y el id llega en `params`.
 * Es una función y no un método para que no pueda despacharse como `action`.
 */
const extractTaskId = (request: RequestDto & { params?: { id?: string } }): string => {
  const pathParameters = typeof request.path === 'object' ? (request.path as { id?: string } | null) : null;
  const id = pathParameters?.id ?? request.params?.id;
  if (!id?.trim()) {
    throw new ValidationException(EXCEPTION_CONSTANT.VALIDATION_EXCEPTION.code, 'El id de la tarea es obligatorio.');
  }
  return id;
};

@Controller()
export class TaskController {
  private readonly logger: Logger = new Logger(TaskController.name);

  constructor(
    private readonly taskValidation: TaskValidation,
    private readonly taskService: TaskService,
  ) {}

  public async createTask(request: RequestDto): Promise<any> {
    this.logger.log('TaskController:createTask - Payload incoming details:', request);
    const body = (request.body || (request as any).body) as CreateTaskRequest;

    await this.taskValidation.validateCreateTask(body);
    const result = await this.taskService.createTask(body);

    return {
      status: 'SUCCESS',
      message: 'Task created successfully.',
      task: result,
    };
  }

  public async getTasks(request: RequestDto): Promise<any> {
    this.logger.log('TaskController:getTasks');
    this.logger.debug(request);
    return this.taskService.getTasks();
  }

  public async getTask(request: RequestDto): Promise<any> {
    this.logger.log('TaskController:getTask');
    this.logger.debug(request);
    const id = extractTaskId(request);
    return this.taskService.getTask(id);
  }

  public async updateTask(request: RequestDto): Promise<any> {
    this.logger.log('TaskController:updateTask');
    this.logger.debug(request);
    const id = extractTaskId(request);
    const body = (request.body || (request as any).body) as UpdateTaskRequest;
    return this.taskService.updateTask(id, body);
  }

  public async deleteTask(request: RequestDto): Promise<any> {
    this.logger.log('TaskController:deleteTask');
    this.logger.debug(request);
    const id = extractTaskId(request);
    const success = await this.taskService.deleteTask(id);
    return {
      status: 'SUCCESS',
      message: `Task with ID ${id} deleted successfully.`,
      success,
    };
  }
}
