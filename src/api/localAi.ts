import axios from 'axios'

import {config} from '../config'
import {getToday, getCurrentTime} from '../helpers/time'
import {getFunctionCall} from '../helpers/localAiHandler'

function logElapsed(label: string, started: number) {
  console.log(`[timing] ${label}: ${Date.now() - started}ms`)
}

function toSpeechText(text: string) {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-+•]\s+/gm, '')
    .replace(/(^|\s)\d+[.)]\s+/g, '$1')
    .replace(/[*_#>`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function splitIntoSentences(text: string) {
  return toSpeechText(text)
    .split(/(?<=[.!?])\s+/)
    .flatMap((sentence) => {
      const words = sentence.split(' ')
      if (words.length <= 30) return [sentence]
      const chunks: string[] = []
      for (let i = 0; i < words.length; i += 30) {
        chunks.push(words.slice(i, i + 30).join(' '))
      }
      return chunks
    })
    .filter(Boolean)
}

const aiClient = axios.create({
  baseURL: `http://${config.localAiHost}/v1`,
  headers: {
    Authorization: `Bearer ${config.localAiKey}`
  }
})

const systemPrompt = {
  role: 'system',
  content: `
You are a home assistant. Reply in plain text only, with no markdown, asterisks, bullets, numbered lists, headings or code formatting. Keep answers to one or two short sentences.
You MUST respond in structured JSON format when an action is required.
- If an action needs to be taken or when weather information is asked, respond with JSON:
  {
    "action": "<action_name>",
    "parameters": { "key": "value" }
  }
- If user asks about the weather for a location then return then you MUST respond with this:
  {
    "action": "get_weather",
    "paramaters": {
      "location": <coordinates>
    }
  }
- If user asks about the weather for a particular date, i.e. "today", "tomorrow", "Monday", "Tuesday", etc. then respond with this:
  {
    "action": "get_weather_forecast",
    "parameters": {
      "date": <date>
    }
  }
- If no action is required, respond normally.
Today's date is ${getToday()}.
The current time is ${getCurrentTime()}. 
`
}

interface IChatResponse {
  choices: Array<{index: number; message: {content: string; role: string}}>
  model: string
  created: number
}

export const localAi = {
  speechToText: async (audio: Blob) => {
    const started = Date.now()
    //console.log('AUDIO: ', audio)
    const audioBase64 = await new Promise((resolve) => {
      const reader = new FileReader()
      reader.onloadend = () => {
        // Remove the data URL prefix (e.g., "data:audio/wav;base64,")
        const base64 =
          reader && typeof reader.result === 'string'
            ? reader.result.split(',')[1]
            : null
        resolve(base64)
      }
      reader.readAsDataURL(audio)
    })
    //console.log('base64: ', audioBase64)
    //const formData = new FormData()
    //formData.append('audio', audio, 'recording.wav')

    const {data} = await axios.post(
      `http://${config.sttHost}/transcribe`,
      //`http://localhost:3003/transcribe`,
      {audio: audioBase64},
      {
        headers: {
          //'Content-Type': 'multipart/form-data'
          'Content-Type': 'application/json'
        }
      }
    )
    console.log('transcribed result: ', data)
    logElapsed('speechToText', started)

    return data ? data.text : ''
    // return result.data.transcription || ''
  },

  textToSpeech: async (text: string) => {
    const started = Date.now()
    //const result = await axios.post(`http://${config.whisperHost}/ai/tts`, {
    const result = await axios.post(
      `http://${config.ttsHost}/speak`,
      {text: toSpeechText(text)},
      {
        responseType: 'blob',
        headers: {
          //'Content-Type': 'multipart/form-data'
          'Content-Type': 'application/json'
        }
      }
    )

    console.log('TTS result: ', result)
    logElapsed('textToSpeech', started)
    return result.data
  },

  chat: async (transcription: string) => {
    const started = Date.now()
    const result = await aiClient.post('/chat/completions', {
      model: config.localAiModel,
      chat_template_kwargs: {enable_thinking: false},
      messages: [
        systemPrompt,
        {
          role: 'user',
          content: transcription
        }
      ]
    })
    const content = result.data.choices[0].message.content

    if (!content) {
      logElapsed('chat', started)
      return 'Sorry, something went wrong'
    }

    let parsed
    try {
      parsed = JSON.parse(content)
    } catch (_error) {
      logElapsed('chat', started)
      return content
    }

    if (parsed.action && parsed.parameters) {
      const customFunction = getFunctionCall(parsed.action)

      if (customFunction) {
        console.log('parsed: ', parsed)
        const functionResult = await customFunction.functionCall(
          parsed.parameters
        )
        console.log('Custom Function result: ', functionResult)
        const transcriptionResponse = customFunction.responseHandler({
          ...parsed,
          ...functionResult
        })

        console.log('transcription response: ', transcriptionResponse)
        logElapsed('chat', started)
        return transcriptionResponse
      }
    }

    logElapsed('chat', started)
    return content
  },

  converse: async (audio: Blob) => {
    const started = Date.now()
    const transcription = await localAi.speechToText(audio)

    const result = await aiClient.post('/chat/completions', {
      model: config.localAiModel,
      chat_template_kwargs: {enable_thinking: false},
      messages: [
        systemPrompt,
        {
          role: 'user',
          content: transcription
        }
      ]
    })

    console.log('result: ', result)
    logElapsed('converse', started)
    return result.data.choices[0].message.content
  }
}
