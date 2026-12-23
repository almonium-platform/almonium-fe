// The production nginx routes serve HTML and XML directly from Spring.
const host = require('node:fs').existsSync('/.dockerenv') ? 'host.docker.internal' : '127.0.0.1';
module.exports = {
  '^/(?:dictionary(?:/|[?]|$)|sitemap(?:-books|-dictionary(?:-[a-z]{2,3}-[0-9]+)?)?[.]xml(?:[?]|$))': {
    target: 'http://' + host + ':9998',
    changeOrigin: true,
    rewrite: path => '/v1/public' + path,
    configure: proxy => {
      proxy.on('proxyReq', request => {
        request.removeHeader('cookie');
        request.removeHeader('authorization');
      });
      proxy.on('proxyRes', response => { delete response.headers['set-cookie']; });
    },
  },
};
