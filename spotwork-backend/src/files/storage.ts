import { ContainerClient } from '@azure/storage-blob';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { Readable } from 'node:stream';
import type { Env } from '../config/env.js';

/** Where the contents of files are kept. Their names, owners and places are in the database. */
export interface Storage {
  put(id: string, path: string): Promise<void>;
  get(id: string): Promise<Readable>;
  /** Not an error when it is already gone. */
  remove(id: string): Promise<void>;
}

class DiskStorage implements Storage {
  constructor(private readonly root: string) {}

  /** Ids are made by the API, never by a caller. */
  private at = (id: string) => join(this.root, id.slice(-2), id);

  async put(id: string, path: string) {
    await mkdir(dirname(this.at(id)), { recursive: true });
    await copyFile(path, this.at(id));
  }

  get(id: string): Promise<Readable> {
    const stream = createReadStream(this.at(id));
    return new Promise((done, failed) => stream.once('open', () => done(stream)).once('error', failed));
  }

  remove(id: string) {
    return rm(this.at(id), { force: true });
  }
}

class AzureStorage implements Storage {
  private readonly container: ContainerClient;
  private ready?: Promise<unknown>;

  constructor(connection: string, name: string) {
    this.container = new ContainerClient(connection, name);
  }

  async put(id: string, path: string) {
    // Private: nobody can read it without the key.
    this.ready ??= this.container.createIfNotExists();
    try {
      await this.ready;
    } catch (error) {
      this.ready = undefined;
      throw error;
    }
    await this.container.getBlockBlobClient(id).uploadFile(path, { blobHTTPHeaders: { blobContentType: 'application/octet-stream' } });
  }

  async get(id: string) {
    const { readableStreamBody } = await this.container.getBlobClient(id).download();
    return readableStreamBody as Readable;
  }

  async remove(id: string) {
    await this.container.getBlobClient(id).deleteIfExists();
  }
}

export const STORAGE = Symbol('STORAGE');
export const createStorage = (env: Env): Storage =>
  env.AZURE_STORAGE_CONNECTION_STRING ? new AzureStorage(env.AZURE_STORAGE_CONNECTION_STRING, env.AZURE_STORAGE_CONTAINER) : new DiskStorage(resolve(env.STORAGE_DIR || '.local/files'));
