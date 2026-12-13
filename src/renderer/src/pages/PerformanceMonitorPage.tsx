import { useEffect, useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { GaugeCard } from '@/components/perf/GaugeCard'
import { SystemInfoHeader } from '@/components/perf/SystemInfoHeader'
import { TimeSeriesChart } from '@/components/perf/TimeSeriesChart'
import { AlertBanner } from '@/components/perf/AlertBanner'
import { DiskHealthPanel } from '@/components/perf/DiskHealthPanel'
import { AppMemoryPanel } from '@/components/perf/AppMemoryPanel'
import { MemoryContext } from '@/components/perf/MemoryContext'
import { TemperaturePanel } from '@/components/perf/TemperaturePanel'
import { usePerfStore } from '@/stores/perf-store'
import { formatBytes, formatSpeed } from '@/lib/utils'
import { createPerfSession } from '@/lib/perf-session'
import { usePlatform } from '@/hooks/usePlatform'

/**
 * The greeting that opens the home page, by local clock.
 *
 * Split out so the boundaries are testable and obvious: morning until noon,
 * afternoon until 19:00, evening after that.
 */
function greetingKeyForHour(
  hour: number
): 'greetingMorning' | 'greetingAfternoon' | 'greetingEvening' {
  if (hour < 12) return 'greetingMorning'
  if (hour < 19) return 'greetingAfternoon'
  return 'greetingEvening'
}

export function PerformanceMonitorPage() {
  const { t } = useTranslation('performance')
  const { userName } = usePlatform()
  const systemInfo = usePerfStore((s) => s.systemInfo)
  const snapshot = usePerfStore((s) => s.currentSnapshot)
  const history = usePerfStore((s) => s.history)
  const isMonitoring = usePerfStore((s) => s.isMonitoring)
  const timeRange = usePerfStore((s) => s.timeRange)
  const setSystemInfo = usePerfStore((s) => s.setSystemInfo)
  const pushSnapshot = usePerfStore((s) => s.pushSnapshot)
  const setProcessList = usePerfStore((s) => s.setProcessList)
  const diskHealth = usePerfStore((s) => s.diskHealth)
  const setDiskHealth = usePerfStore((s) => s.setDiskHealth)
  const setMonitoring = usePerfStore((s) => s.setMonitoring)
  const reset = usePerfStore((s) => s.reset)

  const [starting, setStarting] = useState(true)
  const [startError, setStartError] = useState(false)

  const session = useRef<ReturnType<typeof createPerfSession> | null>(null)

  useEffect(() => {
    let disposed = false
    const current = createPerfSession(window.kudu, {
      info: setSystemInfo,
      disks: setDiskHealth,
      snapshot: pushSnapshot,
      processes: setProcessList
    })
    session.current = current
    current
      .start()
      .then((active) => {
        if (active) setMonitoring(true)
      })
      .catch(() => {
        if (!disposed) {
          setStartError(true)
          toast.error(t('failedToStartToast'))
        }
      })
      .finally(() => {
        if (!disposed) setStarting(false)
      })
    return () => {
      disposed = true
      current.dispose()
      session.current = null
      reset()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // The name is whatever the OS reports; when it cannot say, the greeting
  // stands on its own rather than reading "Hello, undefined".
  const baseGreeting = t('home.' + greetingKeyForHour(new Date().getHours()))
  const greeting = userName
    ? t('home.greetingWithName', { greeting: baseGreeting, name: userName })
    : baseGreeting

  return (
    <div className="feature-page performance-page mx-auto max-w-[1320px]">
      <PageHeader title={greeting} description={t('home.subtitle')} />

      <SystemInfoHeader info={systemInfo} uptime={snapshot?.uptime ?? 0} />

      <AlertBanner snapshot={snapshot} history={history} />

      {/* Gauges */}
      <div className="pulse-performance-metrics">
        <GaugeCard
          label={t('gaugeCpu')}
          percent={snapshot?.cpu.overall ?? null}
          detail={
            snapshot
              ? t('cpuThreadsDetail', { count: snapshot.cpu.perCore.length })
              : t('noDataPlaceholder')
          }
        />
        <GaugeCard
          label={t('gaugeMemory')}
          percent={snapshot?.memory.percent ?? null}
          detail={
            snapshot
              ? `${formatBytes(snapshot.memory.usedBytes, 1)} / ${formatBytes(snapshot.memory.totalBytes, 1)}`
              : t('noDataPlaceholder')
          }
        />
        <GaugeCard
          label={t('gaugeDiskIo')}
          percent={null}
          value={
            snapshot
              ? formatSpeed(snapshot.disk.readBytesPerSec + snapshot.disk.writeBytesPerSec)
              : t('noDataPlaceholder')
          }
          detail={
            snapshot
              ? t('diskIoDetail', {
                  read: formatSpeed(snapshot.disk.readBytesPerSec),
                  write: formatSpeed(snapshot.disk.writeBytesPerSec)
                })
              : t('noDataPlaceholder')
          }
        />
        <GaugeCard
          label={t('gaugeNetwork')}
          percent={null}
          value={
            snapshot
              ? formatSpeed(snapshot.network.rxBytesPerSec + snapshot.network.txBytesPerSec)
              : t('noDataPlaceholder')
          }
          detail={
            snapshot
              ? `${formatSpeed(snapshot.network.rxBytesPerSec)} / ${formatSpeed(snapshot.network.txBytesPerSec)}`
              : t('noDataPlaceholder')
          }
        />
      </div>

      <MemoryContext />

      <TemperaturePanel temperatures={snapshot?.temperatures} />

      {/* Charts */}
      <div className="pulse-performance-charts">
        <TimeSeriesChart
          history={history}
          timeRange={timeRange}
          dataKey="cpu"
          label={t('chartCpuUsage')}
          color="var(--accent)"
        />
        <TimeSeriesChart
          history={history}
          timeRange={timeRange}
          dataKey="memory"
          label={t('chartMemoryUsage')}
          color="var(--success)"
        />
        <TimeSeriesChart
          history={history}
          timeRange={timeRange}
          dataKey="disk"
          label={t('chartDiskIo')}
          color="var(--info)"
        />
      </div>

      {/* Disk Health */}
      <DiskHealthPanel disks={diskHealth} />

      {/* Process Table */}
      <AppMemoryPanel
        starting={starting}
        startError={startError}
        paused={!isMonitoring && !starting}
      />
    </div>
  )
}
