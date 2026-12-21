import { runBot } from './vendor/makefun-bot.ts'
import { makeTrader } from './strategy.ts'

await runBot(makeTrader())
