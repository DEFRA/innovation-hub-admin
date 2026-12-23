import { vi } from 'vitest'

const mockReadFileSync = vi.fn()
const mockLoggerError = vi.fn()
const mockLoggerWarn = vi.fn()

vi.mock('node:fs', async () => {
  const nodeFs = await import('node:fs')

  return {
    ...nodeFs,
    readFileSync: () => mockReadFileSync()
  }
})
vi.mock('../../../server/common/helpers/logging/logger.js', () => ({
  createLogger: () => ({ error: mockLoggerError, warn: mockLoggerWarn })
}))
vi.mock(import('#/config/config.js'), async (importOriginal) => {
  const originalModule = await importOriginal()
  return {
    config: {
      get(key) {
        if (key === 'isProduction') return true
        return originalModule.config.get(key)
      }
    }
  }
})

describe('context and cache', () => {
  beforeEach(() => {
    mockReadFileSync.mockReset()
    mockLoggerError.mockReset()
    vi.resetModules()
  })

  describe('#context', () => {
    const mockRequest = { path: '/' }

    describe('When Vite manifest file read succeeds', () => {
      let contextImport
      let contextResult

      beforeAll(async () => {
        contextImport = await import('./context.js')
      })

      beforeEach(() => {
        mockReadFileSync.mockReturnValue(
          JSON.stringify({
            'src/client/javascripts/application.js': {
              file: 'assets/application-abc123.js'
            },
            'src/client/stylesheets/application.scss': {
              file: 'assets/applicationCss-def456.css'
            }
          })
        )

        contextResult = contextImport.context(mockRequest)
      })

      test('Should provide expected context', () => {
        expect(contextResult).toMatchObject({
          assetPath: '/public/assets',
          getAssetPath: expect.any(Function),
          serviceName: 'Innovation Hub admin',
          serviceUrl: '/'
        })
      })

      describe('With valid asset path', () => {
        test('gives the stylesheet its open path', () => {
          expect(
            contextResult.getAssetPath(
              'src/client/stylesheets/application.scss'
            )
          ).toBe('/public/assets/applicationCss-def456.css')
        })

        test('gives a script its protected path', () => {
          expect(
            contextResult.getAssetPath('src/client/javascripts/application.js')
          ).toBe('/assets/application-abc123.js')
        })
      })

      describe('With invalid asset path', () => {
        test('gives any other file the protected path', () => {
          expect(contextResult.getAssetPath('an-image.png')).toBe(
            '/assets/an-image.png'
          )
        })
      })
    })

    describe('When Vite manifest file read fails', () => {
      let contextImport

      beforeAll(async () => {
        contextImport = await import('./context.js')
      })

      beforeEach(() => {
        mockReadFileSync.mockReturnValue(new Error('File not found'))

        contextImport.context(mockRequest)
      })

      test('Should log that the Vite Manifest file is not available', () => {
        expect(mockLoggerError).toHaveBeenCalledWith(
          'Vite manifest.json not found'
        )
      })
    })
  })

  describe('#context cache', () => {
    const mockRequest = { path: '/' }
    let contextResult

    describe('Vite manifest file cache', () => {
      let contextImport

      beforeAll(async () => {
        contextImport = await import('./context.js')
      })

      beforeEach(() => {
        // Return JSON string
        mockReadFileSync.mockReturnValue(`{
        "application.js": "javascripts/application.js",
        "stylesheets/application.scss": "stylesheets/application.css"
      }`)

        contextResult = contextImport.context(mockRequest)
      })

      test('Should read file', () => {
        expect(mockReadFileSync).toHaveBeenCalled()
      })

      test('Should use cache', () => {
        expect(mockReadFileSync).not.toHaveBeenCalled()
      })

      test('Should provide expected context', () => {
        expect(contextResult).toMatchObject({
          assetPath: '/public/assets',
          getAssetPath: expect.any(Function),
          serviceName: 'Innovation Hub admin',
          serviceUrl: '/'
        })
      })
    })
  })
})
