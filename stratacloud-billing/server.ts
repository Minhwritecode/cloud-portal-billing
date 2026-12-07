import 'reflect-metadata';
import express from 'express';
import path from 'path';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { AppModule } from './src/server/app.module';

async function bootstrap() {
  const expressApp = express();
  expressApp.use(express.json());
  expressApp.use(express.urlencoded({ extended: true }));

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    expressApp.use((req, res, next) => {
      if (req.path.startsWith('/api')) {
        return next();
      }
      return vite.middlewares(req, res, next);
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    expressApp.use(express.static(distDir));
    expressApp.use((req, res, next) => {
      if (req.path.startsWith('/api')) {
        return next();
      }
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Express 4 throws on reading `app.router` (configurable: false), whereas NestJS v11
  // ExpressAdapter checks `instance.router`. Proxy `router` -> `_router` cleanly.
  const proxiedExpress = new Proxy(expressApp, {
    get(target, prop, receiver) {
      if (prop === 'router') {
        return (target as unknown as { _router?: unknown })._router;
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });

  const nestApp = await NestFactory.create(AppModule, new ExpressAdapter(proxiedExpress), {
    bodyParser: false,
    logger: ['error', 'warn'],
  });

  await nestApp.init();

  const port = Number(process.env.PORT || 3000);
  expressApp.listen(port, '0.0.0.0', () => {
    console.log(`Cloud Portal NestJS + Vite server listening on http://0.0.0.0:${port}`);
  });
}

bootstrap();
