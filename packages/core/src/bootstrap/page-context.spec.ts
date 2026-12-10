import { afterEach, describe, expect, it, vi } from 'vitest'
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
    vi.useRealTimers()
  })

  it('returns at once when the site facts are already present', async () => {
    let calls = 0
    ;(window as any).mw = {
      config: {
        get: () => {
          calls++
          return CONFIG
        },
      },
    }
    const page = await readPageContextWhenReady()
    expect(page.wgServer).toBe('//zh.example.org')
    expect(calls).toBe(1)
  })

  it('retries while wgServer is missing then returns the completed config', async () => {
    vi.useFakeTimers()
    const configs: Array<Record<string, unknown> | undefined> = [
      undefined,
      { wgPageName: 'Main_Page' },
      CONFIG,
    ]
    ;(window as any).mw = { config: { get: () => configs.shift() } }
    const promise = readPageContextWhenReady()
    await vi.advanceTimersByTimeAsync(50)
    await vi.advanceTimersByTimeAsync(50)
    const page = await promise
    expect(page.wgServer).toBe('//zh.example.org')
    expect(page.wgPageName).toBeUndefined()
  })

  it('throws MissingPageContextError after the timeout if the site facts never arrive', async () => {
    vi.useFakeTimers()
    ;(window as any).mw = { config: { get: () => undefined } }
    const promise = readPageContextWhenReady()
    const assertion = expect(promise).rejects.toThrow(MissingPageContextError)
    await vi.advanceTimersByTimeAsync(10_000)
    await assertion
  })
})
