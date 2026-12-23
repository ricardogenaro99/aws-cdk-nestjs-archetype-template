import { AppException } from '../application/exception/AppException';
import { BusinessException } from './business.exception';
import { EXCEPTION_CONSTANT } from './exceptions.constant';
import { HTTP_CONSTANT } from './http.constant';
import { ValidationException } from './validation.exception';

export interface ErrorEnvelope {
  httpStatus: number;
  code: string;
  message: string;
  details: string[];
}

interface ErrorLike {
  httpStatus?: unknown;
  code?: unknown;
  message?: unknown;
  details?: unknown;
}

const INTERNAL_ERROR = HTTP_CONSTANT.INTERNAL_SERVER_ERROR_STATUS.code;
const UNHANDLED = EXCEPTION_CONSTANT.UNHANDLED_EXCEPTION;

/**
 * Estados de error que TemplateLambdaIntegration sabe traducir. Un estado nuevo debe añadirse
 * a HTTP_CONSTANT y a la integración CDK; cualquier otro se responde como 500.
 */
export const SUPPORTED_ERROR_STATUSES: readonly number[] = Object.values(HTTP_CONSTANT)
  .map(({ code }) => code)
  .filter((code) => code >= 400);

const resolveHttpStatus = (error: unknown): number => {
  if (error instanceof BusinessException) {
    return HTTP_CONSTANT.UNPROCESSABLE_ENTITY_STATUS.code;
  }
  if (error instanceof ValidationException) {
    return HTTP_CONSTANT.BAD_REQUEST_STATUS.code;
  }
  const ownStatus = (error as ErrorLike | null | undefined)?.httpStatus;
  return typeof ownStatus === 'number' && SUPPORTED_ERROR_STATUSES.includes(ownStatus) ? ownStatus : INTERNAL_ERROR;
};

const toStringList = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

/** Convierte cualquier error en el cuerpo público de la respuesta, sin campos internos (stack, logger...). */
export const buildErrorEnvelope = (error: unknown): ErrorEnvelope => {
  const httpStatus = resolveHttpStatus(error);
  const isInternal = httpStatus === INTERNAL_ERROR;

  if (isInternal && !(error instanceof AppException)) {
    return { httpStatus, code: UNHANDLED.code, message: UNHANDLED.message, details: [] };
  }

  const source = error as ErrorLike;
  const messages = error instanceof ValidationException ? error.messages : [];

  return {
    httpStatus,
    code: String(source.code || UNHANDLED.code),
    message: messages.join('; ') || String(source.message || UNHANDLED.message),
    details: isInternal ? [] : toStringList(messages.length > 0 ? messages : source.details),
  };
};

/**
 * Error que debe lanzar la Lambda en integraciones no-proxy. API Gateway solo ve `errorMessage`
 * y lo compara con expresiones ancladas a `{"httpStatus":<n>,`: esa clave debe ir siempre primera.
 */
export const toLambdaError = (error: unknown): Error => {
  const { httpStatus, code, message, details } = buildErrorEnvelope(error);
  return new Error(JSON.stringify({ httpStatus, code, message, details }));
};
