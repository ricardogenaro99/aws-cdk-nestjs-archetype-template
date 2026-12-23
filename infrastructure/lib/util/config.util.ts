import { Stage } from '../common/enum';
import { Tags } from 'aws-cdk-lib';
import { Construct } from 'constructs';

/** Valor público y sin protección: solo permite sintetizar y desplegar DESA sin configurar nada. */
export const DEV_JWT_SECRET = 'INSEGURO-solo-desarrollo-define-JWT_SECRET';

export class ConfigUtil {
  public static getCurrentStage(): Stage {
    const stage = (process.env.STAGE || 'DESA').toUpperCase();
    if (Object.values(Stage).includes(stage as Stage)) {
      return stage as Stage;
    }
    return Stage.DESA;
  }

  public static getJwtSecret(stage: string): string {
    const secret = process.env.JWT_SECRET?.trim() || DEV_JWT_SECRET;
    if (stage !== Stage.DESA && secret === DEV_JWT_SECRET) {
      throw new Error(`JWT_SECRET es obligatorio en ${stage}: define un valor propio en .env o en el entorno.`);
    }
    return secret;
  }

  public static setTags(scope: Construct, tags: Record<string, string>): void {
    Object.entries(tags).forEach(([key, value]) => {
      Tags.of(scope).add(key, value);
    });
  }
}
