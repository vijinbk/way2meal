import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** The value's shape depends on the key; SettingsService validates it. */
export class SettingUpdateDto extends createZodDto(z.object({ value: z.unknown() })) {}
