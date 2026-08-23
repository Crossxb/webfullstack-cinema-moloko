/**
 * Envuelve un controlador async para que sus errores lleguen a Express.
 *
 * Express 4 no atrapa las promesas rechazadas: si un `await` falla dentro de
 * un controlador, el pedido queda colgado para siempre. Este ayudante engancha
 * un .catch(next) automático, así el error termina en errorHandler.js.
 *
 * Uso:  router.get('/', asyncHandler(controller.list))
 */
function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

module.exports = asyncHandler;
