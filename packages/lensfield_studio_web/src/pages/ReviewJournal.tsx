import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertDialog, Button, TextArea } from '@radix-ui/themes'
import { CheckIcon, Pencil1Icon, PlusIcon } from '@radix-ui/react-icons'
import { request, saveJson } from '../apis/request'
import { press } from '../features/trade-records/FormDialog'
import { ErrorNotice, Loading } from '../features/trade-records/AccountWorkspace'
import JournalDate from '../features/review-journal/JournalDate'
import TradePicker from '../features/review-journal/TradePicker'
import { grid, Observations, TradeEntry } from '../features/review-journal/Entries'
import {
  currentTradeDay,
  journalPayload,
  type Draft,
  type Journal,
} from '../features/review-journal/model'

const sections = [
  ['trades', '当日交易'],
  ['missed', '错过的机会'],
  ['restrained', '克制的操作'],
  ['discipline', '行为纪律'],
  ['conclusion', '复盘结论'],
] as const

function JournalPage({ day, onChange }: { day: string; onChange: (day: string) => void }) {
  const client = useQueryClient()
  const queryKey = ['review-journals', day]
  const path = '/review-journals/' + day
  const journal = useQuery({
    queryKey,
    queryFn: ({ signal }) => request<Journal>(path, { signal }),
    staleTime: 0,
  })
  const [draft, setDraft] = useState<Draft>()
  const [discard, setDiscard] = useState(false)
  const [active, setActive] = useState(0)
  const scroll = useRef<HTMLDivElement>(null)
  const destination = useRef<number | null>(null)
  const content = draft ?? journal.data
  const save = useMutation({
    mutationFn: async (value: Draft) => saveJson<Journal>(path, 'PUT', await journalPayload(value)),
    onSuccess: async (result) => {
      await client.cancelQueries({ queryKey })
      client.setQueryData(queryKey, result)
      void client.invalidateQueries({ queryKey: ['review-journals', 'dates'] })
      setDraft(undefined)
    },
  })
  const busy = save.isPending
  const editing = !!draft
  useEffect(() => {
    if (!editing) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [editing])

  function trackSection() {
    const node = scroll.current
    if (!node) return
    if (node.scrollTop + node.clientHeight >= node.scrollHeight - 1 && node.scrollTop > 0) {
      setActive(destination.current ?? sections.length - 1)
      return
    }
    const top = node.getBoundingClientRect().top + 38
    let index = 0
    node.querySelectorAll('section').forEach((section, i) => {
      if (section.getBoundingClientRect().top <= top) index = i
    })
    setActive(index)
  }

  return (
    <main className="flex h-[calc(100dvh-49px)] min-h-0 w-full min-w-0 flex-col px-3 sm:px-7 lg:px-10">
      <header className="flex max-h-[35dvh] shrink-0 flex-wrap items-center gap-x-2 gap-y-2 overflow-y-auto overscroll-contain pt-3 pb-2 sm:gap-x-5 sm:pt-4 [scrollbar-width:thin]">
        <h1 className="text-lg font-semibold tracking-tight text-slate-950 sm:text-xl">复盘日志</h1>
        {editing ? (
          <time className="text-sm text-slate-600 tabular-nums max-[390px]:order-last max-[390px]:w-full">
            {day}
          </time>
        ) : (
          <JournalDate day={day} onChange={onChange} />
        )}
        <div className="ml-auto flex items-center gap-2">
          {draft ? (
            <>
              <Button
                color="gray"
                variant="soft"
                className={press}
                disabled={busy}
                onClick={() => {
                  if (draft === journal.data) setDraft(undefined)
                  else setDiscard(true)
                }}
              >
                退出编辑
              </Button>
              <Button
                color="teal"
                className={press}
                loading={busy}
                onClick={() => save.mutate(draft)}
              >
                <CheckIcon />
                保存
              </Button>
            </>
          ) : (
            <Button
              color="teal"
              className={press}
              disabled={!journal.data || journal.isFetching}
              onClick={() => {
                save.reset()
                setDraft(journal.data)
              }}
            >
              <Pencil1Icon className="hidden sm:block" />
              编辑
            </Button>
          )}
        </div>
      </header>
      <nav
        aria-label="日志目录"
        className="flex shrink-0 items-center gap-5 overflow-x-auto border-b border-slate-200 whitespace-nowrap sm:gap-8 [scrollbar-width:none]"
      >
        {sections.map(([key, title], i) => (
          <button
            type="button"
            key={key}
            aria-current={active === i ? 'location' : undefined}
            onClick={(event) => {
              const node = scroll.current
              const target = document.getElementById('journal-' + key)
              if (!node || !target) return
              destination.current = i
              const smooth =
                event.detail > 0 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
              node.scrollTo({
                top:
                  target.getBoundingClientRect().top -
                  node.getBoundingClientRect().top +
                  node.scrollTop,
                behavior: smooth ? 'smooth' : 'instant',
              })
              setActive(i)
            }}
            className={`${press} flex h-11 items-center gap-1.5 border-b-2 text-sm! font-medium! focus-visible:outline-teal-700 focus-visible:-outline-offset-2 ${active === i ? 'border-teal-700 text-teal-800' : 'border-transparent text-slate-500 hover:text-slate-900'}`}
          >
            <span className="text-[11px] tabular-nums opacity-75">0{i + 1}</span>
            {title}
          </button>
        ))}
      </nav>
      {draft && save.error && <ErrorNotice error={save.error} />}
      {journal.isError && !draft && (
        <ErrorNotice error={journal.error} retry={() => void journal.refetch()} />
      )}
      {journal.isPending && <Loading />}
      {content && (
        <div
          ref={scroll}
          onScroll={trackSection}
          onWheel={() => {
            destination.current = null
          }}
          onTouchStart={() => {
            destination.current = null
          }}
          onPointerDown={() => {
            destination.current = null
          }}
          onKeyDown={() => {
            destination.current = null
          }}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]"
        >
          <article className="divide-y divide-slate-200 pr-1 sm:pr-3">
            {sections.map(([key, title], index) => {
              const value = content[key]
              const empty = typeof value === 'string' ? !value.trim() : !value.length
              const observation = key === 'missed' || key === 'restrained'
              return (
                <section
                  key={key}
                  aria-labelledby={'title-' + key}
                  id={'journal-' + key}
                  className="py-6 sm:py-7"
                >
                  <header className="mb-4 flex min-h-8 flex-wrap items-center gap-2 sm:gap-3">
                    <span className="font-mono text-sm font-medium text-teal-700">
                      0{index + 1}
                    </span>
                    <h2
                      id={'title-' + key}
                      className="text-lg font-semibold tracking-tight text-slate-900"
                    >
                      {title}
                    </h2>
                    {Array.isArray(value) && !empty && (
                      <span className="text-xs text-slate-500">
                        {value.length} {key === 'trades' ? '笔' : '项'}
                      </span>
                    )}
                    {draft && (
                      <div className="ml-auto">
                        {key === 'trades' && (
                          <TradePicker
                            day={day}
                            trades={draft.trades}
                            disabled={busy}
                            onChange={(trades) => setDraft({ ...draft, trades })}
                          />
                        )}
                        {observation && (
                          <Button
                            size="2"
                            color="teal"
                            variant="soft"
                            disabled={busy}
                            className={press}
                            aria-label={'添加' + title}
                            onClick={() =>
                              setDraft({
                                ...draft,
                                [key]: [...draft[key], { images: [], description: '' }],
                              })
                            }
                          >
                            <PlusIcon />
                            添加
                          </Button>
                        )}
                      </div>
                    )}
                  </header>
                  {empty && (!draft || Array.isArray(value)) ? (
                    <p className="text-sm leading-6 text-slate-400">
                      {key === 'trades'
                        ? '尚未关联交易记录'
                        : observation
                          ? '暂无记录'
                          : '尚未填写'}
                    </p>
                  ) : key === 'trades' ? (
                    <div className={grid}>
                      {content.trades.map((trade) => (
                        <TradeEntry
                          key={trade.id}
                          trade={trade}
                          unlink={
                            draft && !busy
                              ? () =>
                                  setDraft({
                                    ...draft,
                                    trades: draft.trades.filter((item) => item.id !== trade.id),
                                  })
                              : undefined
                          }
                        />
                      ))}
                    </div>
                  ) : observation ? (
                    <Observations
                      items={content[key]}
                      title={title}
                      disabled={busy}
                      update={draft ? (items) => setDraft({ ...draft, [key]: items }) : undefined}
                    />
                  ) : draft ? (
                    <TextArea
                      aria-label={title}
                      color="teal"
                      rows={5}
                      resize="vertical"
                      maxLength={10000}
                      disabled={busy}
                      value={draft[key]}
                      onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                      placeholder={
                        key === 'discipline'
                          ? '记录今天违反的纪律、当时的情境和原因…'
                          : '今天做得怎么样？哪些需要改进，哪些值得保持？'
                      }
                    />
                  ) : (
                    <p className="max-w-[80ch] text-[15px] leading-7 whitespace-pre-wrap wrap-anywhere text-slate-700">
                      {content[key]}
                    </p>
                  )}
                </section>
              )
            })}
          </article>
        </div>
      )}
      <AlertDialog.Root open={discard} onOpenChange={setDiscard}>
        <AlertDialog.Content maxWidth="400px">
          <AlertDialog.Title size="4">放弃未保存的修改？</AlertDialog.Title>
          <AlertDialog.Description size="2" color="gray">
            退出后将恢复到上次保存的日志。
          </AlertDialog.Description>
          <div className="mt-5 flex justify-end gap-3">
            <AlertDialog.Cancel>
              <Button variant="soft" color="gray" className={press}>
                继续编辑
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action>
              <Button color="red" className={press} onClick={() => setDraft(undefined)}>
                放弃修改
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </main>
  )
}

export default function ReviewJournal() {
  const [day, setDay] = useState(currentTradeDay)
  return <JournalPage key={day} day={day} onChange={setDay} />
}
