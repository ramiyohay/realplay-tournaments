import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { WorkerModule } from "./worker.module";

// bootstrap the worker application context
async function bootstrapWorker() {
  await NestFactory.createApplicationContext(WorkerModule);
}

void bootstrapWorker();
