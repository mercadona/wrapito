import { wrap, configure } from '../../src'
import { render, fireEvent, screen } from '@testing-library/react'
import { vi, expect, beforeAll, afterAll, it } from 'vitest'

import {
  MyAppWithRouting,
  MyComponent,
  history,
  myFakeModule,
} from '../components.mock'

const originalWarn = window.console.warn

beforeAll(() => (window.console.warn = vi.fn()))

afterAll(() => {
  window.console.warn = originalWarn
})

configure({ mount: render })

it('should render an app with routing', () => {
  const { container } = wrap(MyAppWithRouting).mount()

  expect(container).toHaveTextContent('Home')
})

it('should render an app without routing with specific url', () => {
  wrap(MyComponent).atPath('/?query=query').mount()

  expect(screen.getByText('Foo')).toBeInTheDocument()
  expect(window.location.href).toBe('http://localhost:3000/?query=query')
})

it('should store location state in the native history by default', () => {
  const state = { title: 'Native history' }
  wrap(MyComponent).atPath('/details', state).mount()

  expect(window.history.state).toEqual(state)
})

it('should call changeRoute with only the path when no state is provided', () => {
  const changeRoute = vi.fn()
  configure({ changeRoute })
  wrap(MyComponent).atPath('/details').mount()

  expect(changeRoute).toHaveBeenCalledWith('/details')
})

it('should pass location state through changeRoute to the router', async () => {
  configure({ changeRoute: (path, state) => history.push(path, state) })
  wrap(MyAppWithRouting)
    .atPath('/page-using-location-state', { title: 'Route state' })
    .mount()

  expect(await screen.findByText('Route state')).toBeInTheDocument()
})

it('should render an app with routing given an specific path using changeRoute', () => {
  const functionCalledByHomeRoute = vi.spyOn(myFakeModule, 'myFakeFunction')
  configure({ changeRoute: history.push })
  const { container } = wrap(MyAppWithRouting).atPath('/categories').mount()

  expect(functionCalledByHomeRoute).not.toHaveBeenCalledWith('HOME')
  expect(container).toHaveTextContent('Categories')
})

it('should render an app with routing given an specific path using history', () => {
  const functionCalledByHomeRoute = vi.spyOn(myFakeModule, 'myFakeFunction')
  configure({ history })
  const { container } = wrap(MyAppWithRouting).atPath('/categories').mount()

  expect(functionCalledByHomeRoute).not.toHaveBeenCalledWith('HOME')
  expect(container).toHaveTextContent('Categories')
})

it('should warn that history config is deprecated', () => {
  const warn = vi.spyOn(console, 'warn')
  configure({ history })
  wrap(MyAppWithRouting).atPath('/categories').mount()

  expect(warn).toHaveBeenCalledWith(
    'wrapito WARNING: history is DEPRECATED. Pass a changeRoute function to the config instead.',
  )
  configure({ history: null })
})

it('should render an app with a routing logic between pages', () => {
  configure({ changeRoute: history.push })
  const { container, getByText } = wrap(MyAppWithRouting).atPath('/').mount()

  expect(container).toHaveTextContent('Home')

  fireEvent.click(getByText('Go to categories'))

  expect(container).toHaveTextContent('Categories')
})

it('should render an app with a location state', async () => {
  configure({ history })
  wrap(MyAppWithRouting)
    .atPath('/page-using-location-state', { title: 'title' })
    .mount()

  expect(await screen.findByText('title')).toBeInTheDocument()
})
