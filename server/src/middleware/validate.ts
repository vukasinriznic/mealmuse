import { Request, Response, NextFunction } from 'express';
import { ZodType } from 'zod';

type Schemas = { body?: ZodType; query?: ZodType; params?: ZodType };

export const validate = (schemas: Schemas) => (req: Request, res: Response, next: NextFunction) => {
  for (const source of ['body', 'query', 'params'] as const) {
    const schema = schemas[source];
    if (!schema) continue;

    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const errors = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return res.status(400).json({ message: errors[0].message, errors });
    }

    // req.query is read-only in Express 5; controllers keep reading the raw value.
    if (source === 'body') req.body = result.data;
  }
  next();
};
