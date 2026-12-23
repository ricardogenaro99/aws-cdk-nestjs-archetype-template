/**
 * Datos de un error aptos para el log. No se registra el objeto completo porque los clientes HTTP y el
 * SDK de AWS le adjuntan la petición, con cabeceras de autorización y cuerpo incluidos.
 */
export const summarizeError = (error: unknown): Record<string, unknown> => {
  if (typeof error !== 'object' || error === null) {
    return { type: typeof error, message: String(error) };
  }
  const { name, code, httpStatus, message, messages, stack } = error as Record<string, unknown>;
  return { name, code, httpStatus, message: message || messages, stack };
};
