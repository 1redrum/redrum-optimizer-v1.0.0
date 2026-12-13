import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { motion, AnimatePresence } from 'framer-motion'
import { Sparkles, Rocket, Check, ChevronRight, ChevronLeft, Globe } from 'lucide-react'
import { LANGUAGES } from '@/lib/languages'
import { usePlatform } from '@/hooks/usePlatform'
import logoSrc from '@/assets/logo.png'

interface OnboardingProps {
  /** Records that onboarding is done; awaited before anything that can stall. */
  onComplete: () => void | Promise<void>
}

interface OnboardingSettings {
  runAtStartup: boolean
  minimizeToTray: boolean
  scheduledClean: boolean
}

const TOTAL_STEPS = 4

export function Onboarding({ onComplete }: OnboardingProps) {
  const { isPortable } = usePlatform()
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [settings, setSettings] = useState<OnboardingSettings>({
    runAtStartup: true,
    minimizeToTray: true,
    scheduledClean: true
  })

  const applyAndFinish = async () => {
    // Record completion first. Applying the startup preference below shells out
    // to Task Scheduler — three schtasks calls with a 10s timeout each — so the
    // wizard can sit there for seconds before this line would otherwise be
    // reached. Quitting during that window used to lose the flag entirely and
    // the wizard came back on the next launch, forever (issue #269). The
    // preferences are all editable in Settings; the flag is not.
    navigate('/performance')
    await onComplete()

    try {
      const settingsPayload: Record<string, any> = {
        ...(!isPortable && { runAtStartup: settings.runAtStartup }),
        minimizeToTray: settings.minimizeToTray
      }
      if (settings.scheduledClean) {
        settingsPayload.schedule = { enabled: true, frequency: 'weekly', day: 1, hour: 9 }
      }
      await window.kudu?.settingsSet?.(settingsPayload)
      if (!isPortable) await window.kudu?.applyStartup?.(settings.runAtStartup).catch(() => {})
      window.kudu?.applyTray?.(settings.minimizeToTray)
    } catch {
      // Best-effort
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.6)' }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3 }}
        className="relative w-full max-w-lg rounded-2xl p-8"
        style={{ background: 'var(--flyout-bg)', border: '1px solid var(--border-strong)' }}
      >
        <AnimatePresence mode="wait">
          {step === 0 && <LanguageStep key="language" onNext={() => setStep(1)} />}
          {step === 1 && (
            <WelcomeStep key="welcome" onBack={() => setStep(0)} onNext={() => setStep(2)} />
          )}
          {step === 2 && (
            <SettingsStep
              key="settings"
              settings={settings}
              onChange={setSettings}
              onBack={() => setStep(1)}
              onNext={() => setStep(3)}
            />
          )}
          {step === 3 && (
            <FinishStep
              key="finish"
              scheduledClean={settings.scheduledClean}
              onBack={() => setStep(2)}
              onFinish={applyAndFinish}
            />
          )}
        </AnimatePresence>

        {/* Step dots */}
        <div className="mt-8 flex justify-center gap-2">
          {Array.from({ length: TOTAL_STEPS }, (_, i) => (
            <div
              key={i}
              className="h-1.5 rounded-full transition-all duration-300"
              style={{
                width: i === step ? 24 : 8,
                background: i === step ? 'var(--accent)' : 'var(--border-strong)'
              }}
            />
          ))}
        </div>
      </motion.div>
    </div>
  )
}

function StepWrapper({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.2 }}
    >
      {children}
    </motion.div>
  )
}

function LanguageStep({ onNext }: { onNext: () => void }) {
  const { t } = useTranslation('onboarding')
  const [selected, setSelected] = useState(i18next.language)

  const handleSelect = (code: string) => {
    setSelected(code)
    i18next.changeLanguage(code)
    window.kudu?.settingsSet?.({ language: code }).catch(() => {})
  }

  return (
    <StepWrapper>
      <div className="flex flex-col items-center text-center">
        <div
          className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl"
          style={{ background: 'var(--bg-hover)' }}
        >
          <Globe className="h-8 w-8" style={{ color: 'var(--text-secondary)' }} strokeWidth={1.5} />
        </div>
        <h2 className="mb-1 text-[18px] font-bold text-[var(--text-primary)]">
          {t('chooseLanguageTitle')}
        </h2>
        <p className="mb-5 text-[13px] text-[var(--text-muted)]">
          {t('chooseLanguageDescription')}
        </p>

        <div className="mb-6 grid max-h-[240px] w-full grid-cols-2 gap-1.5 overflow-y-auto rounded-xl p-1">
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              onClick={() => handleSelect(lang.code)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] transition-colors"
              style={{
                background: selected === lang.code ? 'var(--bg-hover)' : 'var(--bg-subtle)',
                border:
                  selected === lang.code
                    ? '1px solid var(--border-strong)'
                    : '1px solid transparent',
                color: selected === lang.code ? 'var(--text-primary)' : 'var(--text-secondary)'
              }}
            >
              <span className="font-medium">{lang.nativeName}</span>
              {selected === lang.code && (
                <Check
                  className="ml-auto h-3.5 w-3.5 shrink-0"
                  style={{ color: 'var(--text-primary)' }}
                  strokeWidth={2.5}
                />
              )}
            </button>
          ))}
        </div>

        <button
          onClick={onNext}
          className="onboarding-primary flex items-center gap-2 px-8 py-3 text-[14px]"
        >
          {t('continue')} <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </StepWrapper>
  )
}

function WelcomeStep({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const { t } = useTranslation('onboarding')
  const { platform } = usePlatform()
  const isWin = platform === 'win32'
  return (
    <StepWrapper>
      <div className="flex flex-col items-center text-center">
        <img src={logoSrc} alt="REDRUM" className="mb-5 h-20 w-20 rounded-2xl" />
        <h2 className="mb-2 text-[22px] font-bold text-[var(--text-primary)]">
          {t('welcomeTitle')}
        </h2>
        <p className="mb-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {isWin ? t('welcomeDescriptionWindows') : t('welcomeDescriptionOther')}
        </p>
        <div className="mb-6 mt-4 flex gap-4">
          <Feature icon={Sparkles} label={t('featureSmartCleaning')} />
          <Feature icon={Rocket} label={t('featureFasterBoot')} />
          <Feature icon={Check} label={t('featureSafeSecure')} />
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="onboarding-ghost flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium"
          >
            <Globe className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onNext}
            className="onboarding-primary flex items-center gap-2 px-8 py-3 text-[14px]"
          >
            {t('getStarted')} <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </StepWrapper>
  )
}

function Feature({ icon: Icon, label }: { icon: typeof Sparkles; label: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        className="flex h-10 w-10 items-center justify-center rounded-xl"
        style={{ background: 'var(--bg-hover)' }}
      >
        <Icon
          className="h-4.5 w-4.5"
          style={{ color: 'var(--text-secondary)' }}
          strokeWidth={1.8}
        />
      </div>
      <span className="text-[11px] font-medium text-[var(--text-muted)]">{label}</span>
    </div>
  )
}

function SettingsStep({
  settings,
  onChange,
  onBack,
  onNext
}: {
  settings: OnboardingSettings
  onChange: (s: OnboardingSettings) => void
  onBack: () => void
  onNext: () => void
}) {
  const { t } = useTranslation('onboarding')
  const { platform, isPortable } = usePlatform()
  const isWin = platform === 'win32'
  return (
    <StepWrapper>
      <div>
        <h2 className="mb-1 text-[18px] font-bold text-[var(--text-primary)]">
          {t('recommendedSetupTitle')}
        </h2>
        <p className="mb-6 text-[13px] text-[var(--text-muted)]">
          {t('recommendedSetupDescription')}
        </p>

        <div className="space-y-1">
          {!isPortable && (
            <SettingRow
              label={t('runAtStartupLabel')}
              desc={isWin ? t('runAtStartupDescriptionWindows') : t('runAtStartupDescriptionOther')}
              checked={settings.runAtStartup}
              onChange={(v) => onChange({ ...settings, runAtStartup: v })}
            />
          )}
          <SettingRow
            label={t('minimizeToTrayLabel')}
            desc={t('minimizeToTrayDescription')}
            checked={settings.minimizeToTray}
            onChange={(v) => onChange({ ...settings, minimizeToTray: v })}
          />
          <SettingRow
            label={t('weeklyAutoCleanLabel')}
            desc={t('weeklyAutoCleanDescription')}
            checked={settings.scheduledClean}
            onChange={(v) => onChange({ ...settings, scheduledClean: v })}
            last
          />
        </div>

        <div className="mt-6 flex items-center justify-between">
          <button
            onClick={onBack}
            className="onboarding-ghost flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> {t('back')}
          </button>
          <button
            onClick={onNext}
            className="onboarding-primary flex items-center gap-2 px-6 py-2.5 text-[14px]"
          >
            {t('continue')} <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </StepWrapper>
  )
}

function SettingRow({
  label,
  desc,
  checked,
  onChange,
  last
}: {
  label: string
  desc: string
  checked: boolean
  onChange: (v: boolean) => void
  last?: boolean
}) {
  return (
    <div
      className="flex items-center justify-between rounded-xl px-4 py-3.5"
      style={{
        background: 'var(--bg-subtle)',
        ...(last ? {} : { marginBottom: 4 })
      }}
    >
      <div className="mr-4">
        <p className="text-[13px] font-medium text-[var(--text-secondary)]">{label}</p>
        <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
          {desc}
        </p>
      </div>
      <Toggle checked={checked} onChange={onChange} />
    </div>
  )
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className="toggle-switch relative h-[26px] w-[46px] shrink-0 rounded-full transition-colors"
      style={{ background: checked ? 'var(--accent)' : 'var(--bg-active)' }}
    >
      <div
        data-on={checked}
        className={`toggle-thumb absolute top-[3px] h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${checked ? 'translate-x-[22px]' : 'translate-x-[3px]'}`}
      />
    </button>
  )
}

function FinishStep({
  scheduledClean,
  onBack,
  onFinish
}: {
  scheduledClean: boolean
  onBack: () => void
  onFinish: () => void
}) {
  const { t } = useTranslation('onboarding')
  return (
    <StepWrapper>
      <div className="flex flex-col items-center text-center">
        <div
          className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl"
          style={{ background: 'var(--bg-hover)' }}
        >
          <Check className="h-8 w-8" style={{ color: 'var(--text-primary)' }} strokeWidth={1.8} />
        </div>
        <h2 className="mb-2 text-[18px] font-bold text-[var(--text-primary)]">
          {t('allSetTitle')}
        </h2>
        <p className="mb-1 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {t('allSetDescription')}
        </p>
        {scheduledClean && (
          <p className="text-[12px]" style={{ color: 'var(--accent)' }}>
            {t('firstScanScheduled')}
          </p>
        )}

        <div className="mt-6 flex items-center gap-3">
          <button
            onClick={onBack}
            className="onboarding-ghost flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> {t('back')}
          </button>
          <button
            onClick={onFinish}
            className="onboarding-primary flex items-center gap-2 px-8 py-3 text-[14px]"
          >
            {t('startCleaning')} <Rocket className="h-4 w-4" />
          </button>
        </div>
      </div>
    </StepWrapper>
  )
}
