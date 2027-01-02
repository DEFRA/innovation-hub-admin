import convict from 'convict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import convictFormatWithValidator from 'convict-format-with-validator'

const dirname = path.dirname(fileURLToPath(import.meta.url))

const eightHoursMs = 28800000
const oneWeekMs = 604800000

const isProduction = process.env.NODE_ENV === 'production'
const isTest = process.env.NODE_ENV === 'test'
const isDevelopment = process.env.NODE_ENV === 'development'

convict.addFormats(convictFormatWithValidator)

export const config = convict({
  serviceVersion: {
    doc: 'The service version, this variable is injected into your docker container in CDP environments',
    format: String,
    nullable: true,
    default: null,
    env: 'SERVICE_VERSION'
  },
  host: {
    doc: 'The IP address to bind',
    format: 'ipaddress',
    default: '0.0.0.0',
    env: 'HOST'
  },
  port: {
    doc: 'The port to bind.',
    format: 'port',
    default: 3000,
    env: 'PORT'
  },
  staticCacheTimeout: {
    doc: 'Static cache timeout in milliseconds',
    format: Number,
    default: oneWeekMs,
    env: 'STATIC_CACHE_TIMEOUT'
  },
  serviceName: {
    doc: 'Applications Service Name',
    format: String,
    default: 'innovation-hub-admin'
  },
  serviceDisplayName: {
    doc: "The service's name as people see it, in every page's header and title. serviceName stays the service's ID, for its logs.",
    format: String,
    default: 'Innovation Hub admin',
    env: 'SERVICE_DISPLAY_NAME'
  },
  root: {
    doc: 'Project root',
    format: String,
    default: path.resolve(dirname, '../..')
  },
  assetPath: {
    doc: 'Path of the open assets: the stylesheet and fonts',
    format: String,
    default: '/public',
    env: 'ASSET_PATH'
  },
  protectedAssetPath: {
    doc: 'Path of every other built asset, which needs sign-in',
    format: String,
    default: '/assets',
    env: 'PROTECTED_ASSET_PATH'
  },
  isProduction: {
    doc: 'If this application running in the production environment',
    format: Boolean,
    default: isProduction
  },
  isDevelopment: {
    doc: 'If this application running in the development environment',
    format: Boolean,
    default: isDevelopment
  },
  isTest: {
    doc: 'If this application running in the test environment',
    format: Boolean,
    default: isTest
  },
  log: {
    enabled: {
      doc: 'Is logging enabled',
      format: Boolean,
      default: process.env.NODE_ENV !== 'test',
      env: 'LOG_ENABLED'
    },
    level: {
      doc: 'Logging level',
      format: ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'],
      default: 'info',
      env: 'LOG_LEVEL'
    },
    format: {
      doc: 'Format to output logs in.',
      format: ['ecs', 'pino-pretty'],
      default: isProduction ? 'ecs' : 'pino-pretty',
      env: 'LOG_FORMAT'
    },
    redact: {
      doc: 'Log paths to redact',
      format: Array,
      default: isProduction
        ? ['req.headers.authorization', 'req.headers.cookie', 'res.headers']
        : [],
      env: 'LOG_REDACT'
    }
  },
  httpProxy: {
    doc: 'HTTP Proxy',
    format: String,
    nullable: true,
    default: null,
    env: 'HTTP_PROXY'
  },
  isSecureContextEnabled: {
    doc: 'Enable Secure Context',
    format: Boolean,
    default: isProduction,
    env: 'ENABLE_SECURE_CONTEXT'
  },
  session: {
    cache: {
      engine: {
        doc: 'backend cache is written to',
        format: ['redis', 'memory'],
        default: isProduction ? 'redis' : 'memory',
        env: 'SESSION_CACHE_ENGINE'
      },
      name: {
        doc: 'server side session cache name',
        format: String,
        default: 'session',
        env: 'SESSION_CACHE_NAME'
      },
      ttl: {
        doc: 'server side session cache ttl',
        format: Number,
        default: eightHoursMs,
        env: 'SESSION_CACHE_TTL'
      }
    },
    cookie: {
      ttl: {
        doc: 'Session cookie ttl',
        format: Number,
        default: eightHoursMs,
        env: 'SESSION_COOKIE_TTL'
      },
      password: {
        doc: 'session cookie password',
        format: String,
        default: 'the-password-must-be-at-least-32-characters-long',
        env: 'SESSION_COOKIE_PASSWORD',
        sensitive: true
      },
      secure: {
        doc: 'set secure flag on cookie',
        format: Boolean,
        default: isProduction,
        env: 'SESSION_COOKIE_SECURE'
      }
    }
  },
  redis: {
    host: {
      doc: 'Redis cache host',
      format: String,
      default: '127.0.0.1',
      env: 'REDIS_HOST'
    },
    username: {
      doc: 'Redis cache username',
      format: String,
      default: '',
      env: 'REDIS_USERNAME'
    },
    password: {
      doc: 'Redis cache password',
      format: '*',
      default: '',
      sensitive: true,
      env: 'REDIS_PASSWORD'
    },
    keyPrefix: {
      doc: 'Redis cache key prefix name used to isolate the cached results across multiple clients',
      format: String,
      default: 'innovation-hub-admin:',
      env: 'REDIS_KEY_PREFIX'
    },
    useSingleInstanceCache: {
      doc: 'Connect to a single instance of redis instead of a cluster.',
      format: Boolean,
      default: !isProduction,
      env: 'USE_SINGLE_INSTANCE_CACHE'
    },
    useTLS: {
      doc: 'Connect to redis using TLS',
      format: Boolean,
      default: isProduction,
      env: 'REDIS_TLS'
    }
  },
  nunjucks: {
    watch: {
      doc: 'Reload templates when they are changed.',
      format: Boolean,
      default: isDevelopment
    },
    noCache: {
      doc: 'Use a cache and recompile templates each time',
      format: Boolean,
      default: isDevelopment
    }
  },
  uploaderFormAction: {
    doc: 'Local development only: the address of the local CDP uploader, which the content import form posts the package to. It is added to the form-action policy. In CDP the upload address is on this service’s own domain, so this is refused there.',
    format: String,
    nullable: true,
    default: isProduction ? null : 'http://localhost:7337',
    env: 'UPLOADER_FORM_ACTION'
  },
  cdpEnvironment: {
    doc: 'The CDP environment the app is running in, or "local" for local development',
    format: [
      'local',
      'infra-dev',
      'management',
      'dev',
      'test',
      'perf-test',
      'ext-test',
      'prod'
    ],
    default: 'local',
    env: 'ENVIRONMENT'
  },
  auth: {
    sessionLifetimeMs: {
      doc: 'How long a signed-in session lasts from sign-in, however active the person is',
      format: 'nat',
      default: eightHoursMs,
      env: 'SESSION_LIFETIME_MS'
    },
    revocationCacheMs: {
      doc: "How long to keep the backend's answer to whether a person's sessions were ended. An ended session stops working within this time",
      format: 'nat',
      default: 60000,
      env: 'SESSION_REVOCATION_CACHE_MS'
    },
    discoveryUri: {
      doc: "The sign-in provider's OpenID discovery document: Entra in CDP, the local stub otherwise",
      format: 'url',
      default: 'http://localhost:8180/entra/.well-known/openid-configuration',
      env: 'OIDC_DISCOVERY_URI'
    },
    clientId: {
      doc: 'The client ID of the Hub app registration',
      format: String,
      default: 'innovation-hub',
      env: 'OIDC_CLIENT_ID'
    },
    scope: {
      doc: 'Scopes asked for at sign-in. In CDP, include the Hub API scope so the access token is for the backend',
      format: String,
      default: 'openid profile email offline_access',
      env: 'OIDC_SCOPE'
    },
    prompt: {
      doc: 'The OpenID prompt sent at sign-in',
      format: ['login', 'consent', 'select_account', 'none'],
      default: 'login',
      env: 'OIDC_PROMPT'
    },
    responseMode: {
      doc: 'How the sign-in provider returns to the callback',
      format: ['query', 'form_post'],
      default: 'query',
      env: 'OIDC_RESPONSE_MODE'
    },
    externalBaseUrl: {
      doc: 'The address people use to reach this service, for the sign-in callback. Locally the admin service runs on port 3002, beside the frontend',
      format: 'url',
      default: 'http://localhost:3002',
      env: 'EXTERNAL_BASE_URL'
    },
    federatedTokenAudience: {
      doc: 'Audience of the AWS web identity token presented to Entra as the client assertion',
      format: String,
      default: 'api://AzureADTokenExchange',
      env: 'OIDC_FEDERATED_TOKEN_AUDIENCE'
    },
    stateCookie: {
      password: {
        doc: 'Encrypts the short-lived cookie that holds the sign-in state',
        format: String,
        default: 'the-state-password-must-be-at-least-32-characters-long',
        env: 'OIDC_STATE_COOKIE_PASSWORD',
        sensitive: true
      },
      sameSite: {
        doc: 'SameSite for the sign-in state cookie. Lax suits the query response mode; form_post needs None',
        format: ['Lax', 'None'],
        default: 'Lax',
        env: 'OIDC_STATE_COOKIE_SAME_SITE'
      }
    }
  },
  editThePackEnabled: {
    doc: 'Whether editors can edit the rest of the pack, and admins switch it on. Off in CDP until phase 2 is agreed. Turn it on in the backend and the frontend first.',
    format: Boolean,
    default: false,
    env: 'EDIT_THE_PACK_ENABLED'
  },
  findAnIdeaEnabled: {
    doc: 'Whether "Find an idea" is on: its filter lists, and a card\'s values. Off in CDP until phase 2 is agreed. Turn it on in the backend first.',
    format: Boolean,
    default: false,
    env: 'FIND_AN_IDEA_ENABLED'
  },
  frontendUrl: {
    doc: "The address of the reader's site, where a card is previewed as its page will look",
    format: 'url',
    default: 'http://localhost:3000',
    env: 'FRONTEND_URL'
  },
  backend: {
    url: {
      doc: 'Base URL of the backend API',
      format: 'url',
      default: 'http://localhost:3001',
      env: 'BACKEND_URL'
    },
    audience: {
      doc: 'Audience of the service token sent to the backend: the backend checks it',
      format: String,
      default: 'innovation-hub-backend',
      env: 'BACKEND_AUDIENCE'
    },
    timeoutMs: {
      doc: 'How long to wait for the backend before giving up, in milliseconds',
      format: 'nat',
      default: 10000,
      env: 'BACKEND_TIMEOUT_MS'
    },
    developmentToken: {
      doc: 'Local development only: the shared token the local backend accepts in place of a web identity token, which local AWS emulators cannot issue. Refused in any CDP environment.',
      format: String,
      nullable: true,
      sensitive: true,
      default: null,
      env: 'BACKEND_DEVELOPMENT_TOKEN'
    }
  },
  tracing: {
    header: {
      doc: 'Which header to track',
      format: String,
      default: 'x-cdp-request-id',
      env: 'TRACING_HEADER'
    }
  }
})

config.validate({ allowed: 'strict' })
