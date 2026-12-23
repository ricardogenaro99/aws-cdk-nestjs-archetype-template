import { Injectable } from '../../../common/Injectable';
import { EXCEPTION_CONSTANT } from '../../../common/core/exceptions.constant';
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
}
