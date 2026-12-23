import { Injectable } from '../../../common/Injectable';
import { EXCEPTION_CONSTANT } from '../../../common/core/exceptions.constant';
import { TASK_STATUSES } from '../../domain/model/Task';
import { ValidationException } from '../../../common/core/validation.exception';

@Injectable()
export class TaskValidation {
  public async validateCreateTask(payload: any): Promise<void> {
    if (!payload?.title || typeof payload.title !== 'string' || payload.title.trim() === '') {
      throw new ValidationException(
        EXCEPTION_CONSTANT.VALIDATION_EXCEPTION.code,
        'El título es obligatorio y debe ser un texto válido.',
      );
    }
  }

  public async validateUpdateTask(payload: any): Promise<void> {
    const { title, description, status } = payload ?? {};
    const errors: string[] = [];

    if (title === undefined && description === undefined && status === undefined) {
      errors.push('Debe enviar al menos uno de estos campos: title, description, status.');
    }
    if (title !== undefined && (typeof title !== 'string' || title.trim() === '')) {
      errors.push('El título debe ser un texto no vacío.');
    }
    if (description !== undefined && typeof description !== 'string') {
      errors.push('La descripción debe ser un texto.');
    }
    if (status !== undefined && !TASK_STATUSES.includes(status)) {
      errors.push(`El estado debe ser uno de: ${TASK_STATUSES.join(', ')}.`);
    }

    if (errors.length > 0) {
      throw new ValidationException(EXCEPTION_CONSTANT.VALIDATION_EXCEPTION.code, errors);
    }
  }
}
