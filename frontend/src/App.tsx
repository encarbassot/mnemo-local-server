import { useEffect, useState } from 'react'
import { Console } from './components/Console/Console'
import { Drive } from './components/Drive/Drive'
import { SplitPane } from './components/SplitPane/SplitPane'
import { driveApi } from './api/drive'
import { useBetty } from './hooks/useBetty'
import styles from './App.module.css'

type MobileTab = 'drive' | 'console'

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768)
  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 768)
    window.addEventListener('resize', handler)
    return () => window.removeEventListener('resize', handler)
  }, [])
  return isMobile
}

export function App() {
  const betty    = useBetty()
  const isMobile = useIsMobile()
  const [mobileTab, setMobileTab] = useState<MobileTab>('console')

  async function applyFileUpdate(newContent: string) {
    if (!betty.contextFile) return
    await driveApi.saveFile(betty.contextFile.path, newContent)
    betty.setContextFile({ ...betty.contextFile, content: newContent })
  }

  const drivePane = (
    <Drive
      onSetContextFile={betty.setContextFile}
      contextFilePath={betty.contextFile?.path ?? null}
    />
  )

  const consolePane = (
    <Console
      messages={betty.messages}
      isProcessing={betty.isProcessing}
      isLoading={betty.isLoading}
      loadProgress={betty.loadProgress}
      isRecording={betty.isRecording}
      isPlaying={betty.isPlaying}
      isAudioActive={betty.isAudioActive}
      audioRefs={betty.audioRefs}
      model={betty.model}
      personality={betty.personality}
      models={betty.models}
      mode={betty.mode}
      contextFile={betty.contextFile}
      onSubmit={betty.respondSilent}
      onSubmitWithSpeech={(text, pastedAttachments) => betty.respond(text, true, pastedAttachments)}
      onRecordStart={betty.startRecording}
      onRecordStop={betty.stopRecording}
      onSpeakMessage={betty.speakText}
      onPauseAudio={betty.pauseAudio}
      onResumeAudio={betty.resumeAudio}
      onStopAudio={betty.stopAudio}
      onClearHistory={betty.clearHistory}
      onModelChange={betty.setModel}
      onPersonalityChange={betty.setPersonality}
      onApplyFileUpdate={applyFileUpdate}
      onClearContext={() => betty.setContextFile(null)}
    />
  )

  return (
    <div className={styles.app}>
      {isMobile ? (
        <>
          <div className={styles.mobileTabBar}>
            <button
              className={mobileTab === 'drive' ? styles.tabActive : styles.tab}
              onClick={() => setMobileTab('drive')}
            >
              DRIVE
            </button>
            <button
              className={mobileTab === 'console' ? styles.tabActive : styles.tab}
              onClick={() => setMobileTab('console')}
            >
              CONSOLE
            </button>
          </div>
          <div className={styles.mobileContent}>
            {mobileTab === 'drive' ? drivePane : consolePane}
          </div>
        </>
      ) : (
        <SplitPane left={drivePane} right={consolePane} />
      )}
    </div>
  )
}
