import { TaskStatus } from '../../../domain/model/Task';

export class UpdateTaskRequest {
  title?: string;
  description?: string;
  status?: TaskStatus;
}
