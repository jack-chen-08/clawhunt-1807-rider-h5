import { PropsWithChildren, useEffect } from 'react'
import './app.css'
import { useStore } from './store'

function App({ children }: PropsWithChildren) {
  const init = useStore((s) => s.init)

  useEffect(() => {
    init()
  }, [init])

  return children
}

export default App
