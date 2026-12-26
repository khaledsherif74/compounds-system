import { z } from 'zod';
import { ROLES, SITE_ROLES } from '@/constants/roles';
import { msg } from './messages';
import { personFields } from './user.schema';

const required = msg('validation.required');

export const SUBDOMAIN_PATTERN = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;

export const password8 = z
  .string()
  .min(1, required)
  .min(8, msg('validation.minLength', { min: 8 }));

const managerSchema = z
  .object({ ...personFields, password: z.string() })
  .superRefine((values, ctx) => {
    if (values.password) {
      const checked = password8.safeParse(values.password);
      if (!checked.success) ctx.addIssue({ ...checked.error.issues[0], path: ['password'] });
    } else if (!values.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['email'],
        message: msg('sites.needEmail'),
      });
    }
  });

export const siteSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, required)
      .min(2, msg('validation.minLength', { min: 2 }))
      .max(100, msg('validation.maxLength', { max: 100 })),
    subdomain: z.string().trim().toLowerCase().regex(SUBDOMAIN_PATTERN, msg('sites.subdomainRule')),
    withManager: z.boolean(),
    manager: z.any(),
  })
  .superRefine((values, ctx) => {
    if (!values.withManager) return;
    const result = managerSchema.safeParse(values.manager);
    if (result.success) return;
    result.error.issues.forEach(item => ctx.addIssue({ ...item, path: ['manager', ...item.path] }));
  });

export const linkMemberSchema = z
  .object({
    identifier: z.string().trim().min(1, required),
    role: z.enum(SITE_ROLES, { errorMap: () => ({ message: required }) }),
    unitCode: z
      .string()
      .trim()
      .max(10, msg('validation.maxLength', { max: 10 })),
  })
  .superRefine((values, ctx) => {
    if (values.role === ROLES.OWNER && !values.unitCode) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['unitCode'], message: required });
    }
  });
