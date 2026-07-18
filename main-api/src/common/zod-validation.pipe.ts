import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import type { ZodType, ZodTypeDef } from 'zod';

// Reuses internal-portal's existing zod convention for request validation
// instead of introducing class-validator as a second competing library.
// The schema's input type is deliberately left as `any` (not defaulted to
// T) — schemas that use .transform()/.pipe() (e.g. process-runs'
// compareQuerySchema, whose `ids` query param comes in as a comma-separated
// string and out as string[]) have a different input than output type.
@Injectable()
export class ZodValidationPipe<T> implements PipeTransform {
  constructor(private readonly schema: ZodType<T, ZodTypeDef, any>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException(result.error.flatten());
    }
    return result.data;
  }
}
