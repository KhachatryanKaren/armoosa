import type { Health } from '@armoosa/contracts';
import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  check(): Health {
    return { status: 'ok', time: new Date().toISOString() };
  }
}
