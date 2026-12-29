import * as React from 'react'

import { mockNetwork, setupLateRequestWarning } from './mockNetwork'
import { getConfig } from './config'
import { updateOptions, getOptions } from './options'
import type {
  Config,
  Response,
  StreamChunk,
  StreamingNetworkConfig,
  Wrap,
  WrapExtensionAPI,
  Extension,
  Extensions,
  BrowserHistory,
} from './models'
import { enhancedSpy } from './utils/tinyspyWrapper'

// @ts-expect-error
beforeEach(() => {
  // @ts-expect-error
  global.fetch = enhancedSpy()
})

// @ts-expect-error
afterEach(() => {
  const { warnOnPendingRequests } = getConfig()
  if (warnOnPendingRequests) {
    // @ts-expect-error
    const testName = expect.getState?.()?.currentTestName
    setupLateRequestWarning(testName)
  }
})

const wrap = (component: unknown): Wrap => {
  updateOptions({
    Component: component,
    responses: [],
    props: {},
    path: '',
    hasPath: false,
    interactionConfig: undefined,
    debug: process.env.npm_config_debugRequests === 'true',
  })

  return wrapWith()
}

const wrapWith = (): Wrap => {
  const extensions = extendWith()

  return {
    withProps,
    withNetwork,
    withStreamingNetwork,
    withInteraction,
    atPath,
    debugRequests,
    mount: getMount,
    ...extensions,
  }
}

const addResponses = (newResponses: Response[]) => {
  const options = getOptions()
  const responses = [...options.responses, ...newResponses]

  updateOptions({ ...options, responses })
}

const applyExtension = (args: any[], extension: Extension) => {
  const wrapExtensionAPI: WrapExtensionAPI = { addResponses }

  extension(wrapExtensionAPI, args)

  return wrapWith()
}

const buildExtensions = (
  alreadyExtended: Extensions,
  extensionName: string,
): Extensions => {
  const { extend: extensions } = getConfig()
  const extension = extensions[extensionName]
  return {
    ...alreadyExtended,
    [extensionName]: (...args: any) => applyExtension(args, extension),
  }
}

const extendWith = () => {
  const { extend: extensions } = getConfig()
  const extensionNames = Object.keys(extensions)

  return extensionNames.reduce(buildExtensions, {})
}

const buildReadableStream = (
  chunks: StreamChunk[],
  delayBetweenChunks: number,
  keepOpen: boolean,
): ReadableStream<Uint8Array<ArrayBuffer>> => {
  const encoder = new TextEncoder()
  return new ReadableStream<Uint8Array<ArrayBuffer>>({
    async start(controller) {
      for (const chunk of chunks) {
        const text = typeof chunk === 'string' ? chunk : chunk.text
        const chunkDelay =
          typeof chunk === 'object' && chunk.delay !== undefined
            ? chunk.delay
            : delayBetweenChunks
        if (chunkDelay > 0) {
          await new Promise(resolve => setTimeout(resolve, chunkDelay))
        }
        controller.enqueue(encoder.encode(text))
      }
      if (!keepOpen) {
        controller.close()
      }
    },
  })
}

const createStreamController = () => {
  const encoder = new TextEncoder()
  let controller: ReadableStreamDefaultController<Uint8Array<ArrayBuffer>>
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(streamController) {
      controller = streamController
    },
  })
  return {
    stream,
    sendChunk: (text: string) => controller.enqueue(encoder.encode(text)),
    close: () => controller.close(),
  }
}

const toStreamingResponse = (config: StreamingNetworkConfig): Response => {
  const {
    path,
    host,
    method = 'GET',
    chunks = [],
    delayBetweenChunks = 0,
    keepOpen = false,
    stream,
  } = config
  return {
    path,
    host,
    method,
    streamBody:
      stream ?? buildReadableStream(chunks, delayBetweenChunks, keepOpen),
  }
}

const withStreamingNetwork = (
  config: StreamingNetworkConfig | StreamingNetworkConfig[],
) => {
  const configs = Array.isArray(config) ? config : [config]
  const options = getOptions()
  updateOptions({
    ...options,
    responses: [...options.responses, ...configs.map(toStreamingResponse)],
  })
  return wrapWith()
}

const withProps = (props: object) => {
  const options = getOptions()
  updateOptions({ ...options, props })
  return wrapWith()
}

const withInteraction = (interactionConfig: unknown) => {
  const options = getOptions()
  updateOptions({ ...options, interactionConfig })
  return wrapWith()
}

const withNetwork = (responses: Response | Response[] = []) => {
  const options = getOptions()
  const listOfResponses = Array.isArray(responses) ? responses : [responses]

  updateOptions({
    ...options,
    responses: [...options.responses, ...listOfResponses],
  })

  return wrapWith()
}

const atPath = (path: string, historyState?: object) => {
  const options = getOptions()
  updateOptions({ ...options, historyState, path, hasPath: true })
  return wrapWith()
}

const debugRequests = () => {
  const options = getOptions()
  updateOptions({ ...options, debug: true })
  return wrapWith()
}

const buildResponses = (responses: Response[]): Response[] => {
  const { defaultResponses = [] } = getConfig()
  return [...responses, ...defaultResponses]
}

const setupRoute = (
  hasPath: boolean,
  path: string,
  historyState: object | undefined,
  history: BrowserHistory | undefined,
  changeRoute: Config['changeRoute'],
) => {
  if (!hasPath) return

  if (history) {
    console.warn(
      'wrapito WARNING: history is DEPRECATED. Pass a changeRoute function to the config instead.',
    )
    console.warn(
      'Read about changeRoute in: https://github.com/mercadona/wrapito#changeRoute',
    )
    history.push(path, historyState)
    return
  }

  if (historyState === undefined) return changeRoute(path)

  changeRoute(path, historyState)
}

const getMount = () => {
  const { portal, portals, changeRoute, history, mount, interaction } =
    getConfig()
  const {
    Component,
    props,
    responses,
    path,
    hasPath,
    debug,
    historyState,
    interactionConfig,
  } = getOptions()

  const C = Component as React.JSXElementConstructor<unknown>

  if (portal) {
    setupPortal(portal)
  }

  if (portals) {
    setupPortals(portals)
  }

  setupRoute(hasPath, path, historyState, history, changeRoute)

  mockNetwork(buildResponses(responses), debug)

  const rendered = mount(<C {...props} />)

  if (interaction) {
    const user = interaction.setup
      ? interaction.setup(interaction.userLib, interactionConfig)
      : interaction.userLib

    return {
      ...rendered,
      user: user,
    }
  }

  return {
    ...rendered,
    user: undefined,
  }
}

const setupPortal = (portalRootId: string) => {
  if (document.getElementById(portalRootId)) {
    return
  }

  const portalRoot = document.createElement('div')
  portalRoot.setAttribute('id', portalRootId)
  portalRoot.setAttribute('data-testid', portalRootId)
  document.body.appendChild(portalRoot)
}

const setupPortals = (portalRootIds: string[]) => {
  portalRootIds.forEach(portal => {
    setupPortal(portal)
  })
}

export { wrap, createStreamController }
