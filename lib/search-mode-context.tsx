"use client"
import React, { createContext, useContext, useState, useEffect, ReactNode } from "react"

type SearchMode = 'keyword' | 'semantic' | 'hybrid' | 'reranked'

type SearchModeContextType = {
  mode: SearchMode
  setMode: (m: SearchMode) => void
  modeLabel: string
  modeColor: string
  modeDescription: string
}

const modeMetadata: Record<SearchMode, { label: string; color: string; description: string }> = {
  keyword: {
    label: 'Keyword BM25',
    color: 'gray',
    description: 'Exact term matching with TF-IDF scoring',
  },
  semantic: {
    label: 'ELSER Semantic',
    color: 'blue',
    description: 'Concept-level understanding via sparse embeddings',
  },
  hybrid: {
    label: 'Hybrid RRF',
    color: 'purple',
    description: 'Reciprocal rank fusion combining keyword + semantic',
  },
  reranked: {
    label: 'Reranked',
    color: 'green',
    description: 'Cross-encoder reranking for precision',
  },
}

const SearchModeContext = createContext<SearchModeContextType>({
  mode: 'hybrid',
  setMode: () => {},
  modeLabel: modeMetadata.hybrid.label,
  modeColor: modeMetadata.hybrid.color,
  modeDescription: modeMetadata.hybrid.description,
})

export function SearchModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<SearchMode>('hybrid')

  useEffect(() => {
    const stored = localStorage.getItem('search-mode') as SearchMode | null
    if (stored && stored in modeMetadata) {
      setModeState(stored)
    }
  }, [])

  const setMode = (m: SearchMode) => {
    setModeState(m)
    localStorage.setItem('search-mode', m)
  }

  const { label: modeLabel, color: modeColor, description: modeDescription } = modeMetadata[mode]

  return (
    <SearchModeContext.Provider value={{ mode, setMode, modeLabel, modeColor, modeDescription }}>
      {children}
    </SearchModeContext.Provider>
  )
}

export function useSearchMode() {
  return useContext(SearchModeContext)
}
