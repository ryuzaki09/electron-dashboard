import React from 'react'
import classnames from 'classnames'

import {config} from '../../config'
import {mainStore} from '../../store/mainStore'

import styles from './index.module.css'

export function WithVoiceAssistantUI({children}: {children: React.ReactNode}) {
  const {voiceAssistantIsListening: isListening} = mainStore()

  React.useEffect(
    () => {
      if (isListening) {
        const audio = new Audio(`${config.localApiUrl}/assets/sounds/awake.wav`)
        audio.play().catch((e) => {
          console.log('Awake sound play failed: ', e)
        })
      }
    },
    [isListening]
  )

  console.log('voice listening: ', isListening)
  return (
    <>
      {children}
      <div className={styles.assistantWrapper}>
        <div
          className={classnames(styles.assistantUI, {
            [styles.assistantActive]: isListening
          })}
        />
      </div>
    </>
  )
}
