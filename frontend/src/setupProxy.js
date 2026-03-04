const { createProxyMiddleware } = require('http-proxy-middleware');

module.exports = function(app) {
  // The proxy target can be set via REACT_APP_API_URL; default to localhost:8000
  const target = process.env.REACT_APP_API_URL || 'http://localhost:8000';
  console.log('Proxying API requests to', target);

  app.use(
    ['/auth', '/datasets', '/models', '/preprocess', '/iot'],
    createProxyMiddleware({ target, changeOrigin: true, secure: false })
  );
};
