import { z } from 'zod';
import { GATE_DIRECTION_LIST } from '@/constants/enums';
import { msg } from './messages';

const text = z
  .string()
  .trim()
  .min(1, msg('validation.required'))
  .max(50, msg('validation.maxLength', { max: 50 }));

export const gateSchema = z.object({
  gateName: text,
  gateCode: text,
  direction: z.array(z.enum(GATE_DIRECTION_LIST)).min(1, msg('validation.directionMin')),
});

export const RELAY_HOST_PATTERN = /^[A-Za-z0-9]([A-Za-z0-9.-]{0,98}[A-Za-z0-9])?(:\d{1,5})?$/;
const STREAM_PATTERN = /^(rtsps?|https?):\/\/\S+$/i;

export const gateFormSchema = gateSchema
  .extend({
    cameraStreamUrl: z
      .string()
      .trim()
      .max(500, msg('validation.maxLength', { max: 500 })),
    machineId: z.string(),
    relayEntryId: z.string().trim(),
    relayExitId: z.string().trim(),
  })
  .superRefine((values, ctx) => {
    const need = (path, ok, key) => {
      if (!ok) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message: msg(key) });
    };
    need('cameraStreamUrl', values.cameraStreamUrl, 'validation.required');
    if (values.cameraStreamUrl) {
      need(
        'cameraStreamUrl',
        STREAM_PATTERN.test(values.cameraStreamUrl),
        'gates.validation.stream',
      );
    }
    for (const [dir, path] of [
      ['In', 'relayEntryId'],
      ['Out', 'relayExitId'],
    ]) {
      if (!values.direction.includes(dir)) continue;
      need(path, values[path], 'validation.required');
      if (values[path]) need(path, RELAY_HOST_PATTERN.test(values[path]), 'gates.validation.relay');
    }
  });
