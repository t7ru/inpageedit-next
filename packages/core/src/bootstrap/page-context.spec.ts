import { afterEach, describe, expect, it } from 'vitest'
import {
  apiEndpointOf,
  bootstrapOf,
  MissingPageContextError,
  readPageContext,
  readPageContextWhenReady,
} from './page-context'

const CONFIG = {
  wgServer: '//zh.example.org',
  wgScriptPath: '/w',
  wgArticlePath: '/wiki/$1',
  wgUserId: null,
  wgUserName: null,
  wgUserLanguage: 'zh-cn',
}

describe('页面上下文推导', () => {
  it('协议相对的 wgServer 按页面协议补全 API 端点', () => {
    expect(apiEndpointOf(readPageContext(CONFIG))).toBe(
      `${location.protocol}//zh.example.org/w/api.php`
    )
  })

  it('匿名用户的 bootstrap 身份为 id 0', () => {
    expect(bootstrapOf(readPageContext(CONFIG)).user).toEqual({ id: 0, name: null })
  })

  it('mw.config 缺少站点变量时中止启动', () => {
    expect(() => readPageContext(undefined)).toThrow(MissingPageContextError)
  })

  it('读到的是浅拷贝，不受原对象后续修改影响', () => {
    const source = { ...CONFIG }
    const page = readPageContext(source)
    source.wgServer = 'changed'
    expect(page.wgServer).toBe('//zh.example.org')
  })
})

describe('readPageContextWhenReady', () => {
  afterEach(() => {
    delete (window as any).mw
  })

  it('returns at once when the site facts are already present', async () => {
    let enqueues = 0
    ;(window as any).mw = {
      config: { get: () => CONFIG },
      loader: {
        enqueue: () => {
          enqueues++
        },
      },
    }
    const page = await readPageContextWhenReady()
    expect(page.wgServer).toBe('//zh.example.org')
    expect(enqueues).toBe(0)
  })

  it('waits for mediawiki.base via enqueue while wgServer is missing', async () => {
    const configs: Array<Record<string, unknown> | undefined> = [undefined, CONFIG]
    let enqueued: unknown
    ;(window as any).mw = {
      config: { get: () => configs.shift() },
      loader: {
        enqueue: (dependencies: string[], ready: () => void) => {
          enqueued = dependencies
          ready()
        },
      },
    }
    const page = await readPageContextWhenReady()
    expect(enqueued).toEqual(['mediawiki.base'])
    expect(page.wgServer).toBe('//zh.example.org')
  })

  it('propagates the enqueue error if mediawiki.base fails', async () => {
    ;(window as any).mw = {
      config: { get: () => undefined },
      loader: {
        enqueue: (_dependencies: string[], _ready: () => void, error: (error: Error) => void) =>
          error(new Error('Failed dependency: mediawiki.base')),
      },
    }
    await expect(readPageContextWhenReady()).rejects.toThrow('Failed dependency: mediawiki.base')
  })

  it('throws MissingPageContextError when enqueue is unavailable', async () => {
    ;(window as any).mw = { config: { get: () => undefined } }
    await expect(readPageContextWhenReady()).rejects.toThrow(MissingPageContextError)
  })
})
