import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import { IFunction } from 'aws-cdk-lib/aws-lambda';

export interface TemplateLambdaIntegrationProps extends Omit<apigateway.LambdaIntegrationOptions, 'proxy'> {
  action: string;
  statusCode?: string;
}

/** Errores con respuesta propia. Deben coincidir con los estados de error de `src/common/core/http.constant.ts`. */
const MAPPED_ERROR_CODES = ['400', '401', '403', '404', '422', '502', '504'];
const FALLBACK_ERROR_CODE = '500';

/** Mismo origen que el preflight de TemplateRestApi (ALL_ORIGINS): sin esta cabecera el navegador oculta la respuesta. */
const CORS_ORIGIN_HEADER = 'method.response.header.Access-Control-Allow-Origin';
const CORS_RESPONSE_PARAMETERS = { [CORS_ORIGIN_HEADER]: "'*'" };

const GENERIC_ERROR_BODY = JSON.stringify({
  httpStatus: 500,
  code: 'ECORE-0004',
  message: 'Unhandled Exception',
  details: [],
});

/**
 * API Gateway compara `selectionPattern` con el `errorMessage` completo (regex de Java). La Lambda lanza
 * `{"httpStatus":<n>,...}` y cada patrón se ancla a ese prefijo; 500 recoge todo lo demás (timeouts, fallos
 * del runtime...). Se usa `[\s\S]` porque `.` no cubre saltos de línea, y `+` para no capturar el éxito.
 */
const errorIntegrationResponses = (): apigateway.IntegrationResponse[] => [
  ...MAPPED_ERROR_CODES.map((statusCode) => ({
    statusCode,
    selectionPattern: `\\{"httpStatus":${statusCode},[\\s\\S]*`,
    responseParameters: CORS_RESPONSE_PARAMETERS,
    responseTemplates: { 'application/json': "$input.path('$.errorMessage')" },
  })),
  {
    statusCode: FALLBACK_ERROR_CODE,
    selectionPattern: `(?!\\{"httpStatus":(?:${MAPPED_ERROR_CODES.join('|')}),)[\\s\\S]+`,
    responseParameters: CORS_RESPONSE_PARAMETERS,
    // Solo se devuelve el mensaje si lo generó la aplicación; el texto de otros errores no debe salir.
    responseTemplates: {
      'application/json': [
        "#set($errorMessage = $input.path('$.errorMessage'))",
        `#if($errorMessage.startsWith('{"httpStatus":${FALLBACK_ERROR_CODE},'))`,
        '$errorMessage',
        '#else',
        GENERIC_ERROR_BODY,
        '#end',
      ].join('\n'),
    },
  },
];

export class TemplateLambdaIntegration extends apigateway.LambdaIntegration {
  /**
   * Respuestas que debe declarar el método: API Gateway rechaza el despliegue si una
   * respuesta de integración no tiene su respuesta de método.
   */
  public static methodResponses(successCode = '200'): apigateway.MethodResponse[] {
    return [successCode, ...MAPPED_ERROR_CODES, FALLBACK_ERROR_CODE].map((statusCode) => ({
      statusCode,
      responseParameters: { [CORS_ORIGIN_HEADER]: true },
    }));
  }

  constructor(handler: IFunction, props: TemplateLambdaIntegrationProps) {
    const successCode = props.statusCode ?? '200';
    const scopePermissionToMethod = props.scopePermissionToMethod ?? false;
    super(handler, {
      proxy: false,
      scopePermissionToMethod,
      ...(scopePermissionToMethod ? { allowTestInvoke: false } : {}),
      // escapeJavaScript convierte ' en \', que no es JSON válido; replaceAll recibe una regex de Java y lo revierte.
      requestTemplates: {
        'application/json': `{
          "action": "${props.action}",
          "body": $input.json('$'),
          "pathParameters": {
            #foreach($p in $input.params().path.keySet())
            "$p": "$util.escapeJavaScript($input.params().path.get($p)).replaceAll("\\\\'","'")"#if($foreach.hasNext),#end
            #end
          },
          "queryStringParameters": {
            #foreach($q in $input.params().querystring.keySet())
            "$q": "$util.escapeJavaScript($input.params().querystring.get($q)).replaceAll("\\\\'","'")"#if($foreach.hasNext),#end
            #end
          },
          "headers": {
            #foreach($h in $input.params().header.keySet())
            "$h": "$util.escapeJavaScript($input.params().header.get($h)).replaceAll("\\\\'","'")"#if($foreach.hasNext),#end
            #end
          }
        }`,
      },
      integrationResponses: [
        {
          statusCode: successCode,
          responseParameters: CORS_RESPONSE_PARAMETERS,
          responseTemplates: {
            'application/json': "$input.json('$.payload')",
          },
        },
        ...errorIntegrationResponses(),
      ],
      ...props,
    });
  }
}
