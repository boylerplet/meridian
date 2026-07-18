import { Module } from '@nestjs/common';

import { BlastFurnaceModule } from './blast-furnace/blast-furnace.module';
import { MachineTypeKpiController } from './machine-type.controller';
import { BLAST_FURNACE_EXTENSION, MACHINE_TYPE_EXTENSIONS, TEA_WITHERING_EXTENSION } from './machine-type.constants';
import { MachineTypeRegistry } from './machine-type-registry.service';
import { TeaWitheringModule } from './tea-withering/tea-withering.module';
import type { MachineTypeExtension } from './types';

@Module({
  imports: [TeaWitheringModule, BlastFurnaceModule],
  controllers: [MachineTypeKpiController],
  providers: [
    {
      provide: MACHINE_TYPE_EXTENSIONS,
      useFactory: (tea: MachineTypeExtension, blast: MachineTypeExtension): MachineTypeExtension[] => [tea, blast],
      inject: [TEA_WITHERING_EXTENSION, BLAST_FURNACE_EXTENSION],
    },
    MachineTypeRegistry,
  ],
  exports: [MachineTypeRegistry],
})
export class MachineTypeRegistryModule {}
