import { z } from 'zod';
import { msg } from './messages';
import { password8 } from './site.schema';
import { personFields } from './user.schema';

export const ADMIN_LEVELS = Object.freeze(['OWNER', 'ENGINEER', 'SUPPORT']);

const optionalPassword8 = z
  .string()
  .refine(value => value === '' || value.length >= 8, msg('validation.minLength', { min: 8 }));

export const buildTeamSchema = isEdit =>
  z
    .object({
      ...personFields,
      password: isEdit ? optionalPassword8 : password8,
      adminLevel: z.enum(ADMIN_LEVELS, {
        errorMap: () => ({ message: msg('validation.required') }),
      }),
      allSites: z.boolean(),
      siteIds: z.array(z.string()),
      adminPermissions: z.array(z.string()).default([]),
    })
    .superRefine((values, ctx) => {
      if (values.adminLevel !== 'OWNER' && !values.allSites && values.siteIds.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['siteIds'],
          message: msg('team.sitesRequired'),
        });
      }
    });
