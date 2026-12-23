import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { SynthesizedStack, synthStack } from '../infrastructure/test/synth-stack';
import { DEV_JWT_SECRET } from '../infrastructure/lib/util/config.util';
import CustomException from '../src/common/application/exception/CustomException';
import { SUPPORTED_ERROR_STATUSES, buildErrorEnvelope, toLambdaError } from '../src/common/core/error-envelope';

interface IntegrationResponse {
  StatusCode: string;
  SelectionPattern?: string;
  ResponseParameters: Record<string, string>;
  ResponseTemplates: Record<string, string>;
}

const TASK_METHOD_COUNT = 5;

const lambdaMethods = ({ template }: SynthesizedStack): any[] =>
  Object.values(template.findResources('AWS::ApiGateway::Method'))
    .map((resource) => resource.Properties)
    .filter((properties) => properties.HttpMethod !== 'OPTIONS');

const logGroups = ({ template }: SynthesizedStack): any[] =>
  Object.values(template.findResources('AWS::Logs::LogGroup'));

describe('stack de infraestructura', () => {
  let desa: SynthesizedStack;
  let prod: SynthesizedStack;

  before(async () => {
    desa = await synthStack('DESA');
    prod = await synthStack('PROD', 'valor-de-prueba');
  });

  it('cada StatusCode de integración tiene su MethodResponse', () => {
    const methods = lambdaMethods(desa);
    assert.equal(methods.length, TASK_METHOD_COUNT);
    for (const method of methods) {
      const integrationCodes = method.Integration.IntegrationResponses.map((r: IntegrationResponse) => r.StatusCode);
      const methodCodes = method.MethodResponses.map((r: { StatusCode: string }) => r.StatusCode);
      assert.equal(new Set(integrationCodes).size, integrationCodes.length, 'StatusCode repetido');
      assert.deepEqual([...integrationCodes].sort(), [...methodCodes].sort());
    }
  });

  it('solo la respuesta de éxito carece de selectionPattern y emite JSON', () => {
    for (const method of lambdaMethods(desa)) {
      const defaults = method.Integration.IntegrationResponses.filter((r: IntegrationResponse) => !r.SelectionPattern);
      assert.equal(defaults.length, 1);
      assert.match(defaults[0].StatusCode, /^2\d\d$/);
      assert.equal(defaults[0].ResponseTemplates['application/json'], "$input.json('$.payload')");
    }
  });

  it('toda respuesta permite cualquier origen y el método declara la cabecera', () => {
    const header = 'method.response.header.Access-Control-Allow-Origin';
    for (const method of lambdaMethods(desa)) {
      for (const response of method.Integration.IntegrationResponses) {
        assert.deepEqual(response.ResponseParameters, { [header]: "'*'" });
      }
      for (const response of method.MethodResponses) {
        assert.deepEqual(response.ResponseParameters, { [header]: true });
      }
    }
  });

  it('la plantilla de petición revierte el escape de apóstrofos', () => {
    for (const method of lambdaMethods(desa)) {
      const request: string = method.Integration.RequestTemplates['application/json'];
      for (const [source, key] of [
        ['path', '$p'],
        ['querystring', '$q'],
        ['header', '$h'],
      ]) {
        // String.raw: en CloudFormation deben quedar exactamente dos barras (regex de Java para una barra literal).
        const suffix = String.raw`.replaceAll("\\'","'")"`;
        assert.ok(
          request.includes(`"${key}": "$util.escapeJavaScript($input.params().${source}.get(${key}))${suffix}`),
          request,
        );
      }
      assert.equal(request.split('replaceAll').length - 1, 3);
    }
  });

  describe('JWT_SECRET', () => {
    const jwtParameter = ({ template }: SynthesizedStack): string =>
      Object.values(template.findResources('AWS::SSM::Parameter')).find((r) =>
        r.Properties.Name.endsWith('/jwt-secret'),
      )?.Properties.Value;

    it('usa un marcador evidente en DESA y el valor propio si existe', async () => {
      assert.equal(jwtParameter(desa), DEV_JWT_SECRET);
      assert.equal(jwtParameter(prod), 'valor-de-prueba');
    });

    for (const stage of ['TEST', 'PROD']) {
      for (const secret of [undefined, '', '  ', DEV_JWT_SECRET]) {
        it(`impide sintetizar ${stage} con ${JSON.stringify(secret)}`, async () => {
          await assert.rejects(synthStack(stage, secret), new RegExp(`JWT_SECRET es obligatorio en ${stage}`));
        });
      }
    }
  });

  describe('selectionPattern', () => {
    /** API Gateway exige coincidencia completa, como Matcher.matches() de Java. */
    const matchingCodes = (errorMessage: string): string[] =>
      lambdaMethods(desa)[0]
        .Integration.IntegrationResponses.filter(
          (r: IntegrationResponse) =>
            r.SelectionPattern && new RegExp(`^(?:${r.SelectionPattern})$`).test(errorMessage),
        )
        .map((r: IntegrationResponse) => r.StatusCode);

    for (const httpStatus of SUPPORTED_ERROR_STATUSES) {
      it(`el error ${httpStatus} de la aplicación solo coincide con ${httpStatus}`, () => {
        const error = new CustomException({
          code: 'X-1',
          // El texto imita otro sobre para comprobar que el patrón está anclado al inicio.
          message: 'Fallo\n{"httpStatus":404,',
          httpStatus,
          details: ['{"httpStatus":400,'],
        });
        assert.deepEqual(matchingCodes(toLambdaError(error).message), [String(httpStatus)]);
      });
    }

    for (const errorMessage of [
      '2026-01-01T00:00:00.000Z 1234 Task timed out after 30.00 seconds',
      'Task timed out after 30.00 seconds',
      'RequestId: 1234 Error: Runtime exited with error: signal: killed',
      "Cannot find module 'x'\nRequire stack:\n- /var/task/App.js",
      '\n{"httpStatus":404,"code":"x"}',
      '{"httpStatus":4040,"code":"x"}',
      '{"httpStatus":409,"code":"x"}',
      '[object Object]',
    ]) {
      it(`un error sin sobre válido solo coincide con 500: ${JSON.stringify(errorMessage)}`, () => {
        assert.deepEqual(matchingCodes(errorMessage), ['500']);
      });
    }

    it('un errorMessage vacío no activa ningún patrón de error', () => {
      assert.deepEqual(matchingCodes(''), []);
    });
  });

  it('el 500 devuelve un cuerpo genérico para errores sin sobre', () => {
    const fallback = lambdaMethods(desa)[0].Integration.IntegrationResponses.find(
      (r: IntegrationResponse) => r.StatusCode === '500',
    );
    const [, , , , generic] = fallback.ResponseTemplates['application/json'].split('\n');
    assert.deepEqual(JSON.parse(generic), buildErrorEnvelope(new Error('interno')));
  });

  it('aplica los tags del servicio con el ambiente real', () => {
    for (const { template, tags } of [desa, prod]) {
      const expected = Object.entries(tags).map(([Key, Value]) => ({ Key, Value }));
      for (const type of ['AWS::DynamoDB::Table', 'AWS::Lambda::Function', 'AWS::ApiGateway::RestApi']) {
        const [resource] = Object.values(template.findResources(type));
        for (const tag of expected) {
          assert.ok(
            resource.Properties.Tags.some((t: typeof tag) => t.Key === tag.Key && t.Value === tag.Value),
            `${type} sin el tag ${tag.Key}`,
          );
        }
      }
    }
    assert.equal(desa.tags.Entorno, 'DESA');
    assert.equal(prod.tags.Entorno, 'PROD');
  });

  it('conserva los logs de Lambda solo en PROD', () => {
    assert.deepEqual(
      logGroups(prod).map((r) => r.DeletionPolicy),
      ['Retain'],
    );
    assert.deepEqual(
      logGroups(desa).map((r) => r.DeletionPolicy),
      ['Delete'],
    );
  });

  it('activa la recuperación a un punto en el tiempo solo en PROD', () => {
    for (const [{ template }, enabled] of [[desa, false] as const, [prod, true] as const]) {
      template.hasResourceProperties('AWS::DynamoDB::Table', {
        PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: enabled },
      });
    }
  });
});
