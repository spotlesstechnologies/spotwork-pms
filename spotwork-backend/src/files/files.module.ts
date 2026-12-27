import { Global, Module } from '@nestjs/common';
import { ENV } from '../config/env.js';
import { FilesController } from './files.controller.js';
import { FilesService } from './files.service.js';
import { ScannerService } from './scanner.service.js';
import { createStorage, STORAGE } from './storage.js';

/** Global, because anything people write may carry files. */
@Global()
@Module({
  controllers: [FilesController],
  providers: [FilesService, ScannerService, { provide: STORAGE, inject: [ENV], useFactory: createStorage }],
  exports: [FilesService],
})
export class FilesModule {}
