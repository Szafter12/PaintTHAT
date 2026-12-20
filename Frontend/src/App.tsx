import { useState, useEffect, useCallback, useRef } from 'react'
import { createRoomRequest, closeRoomRequest } from './api/roomsApi'
import {
	clearStoredAuthToken,
	fetchCurrentHostRequest,
	getStoredAuthToken,
	type AuthHostProfile,
} from './api/authApi'
import { registerUnauthorizedHandler } from './api/httpClient'
import { useGameSocket } from './hooks/useGameSocket'
import { ConnectionBanner } from './components/ConnectionBanner'
import { ErrorBoundary } from './components/ErrorBoundary'
import { logger } from './utils/logger'
import { PlayerDrawView } from './views/PlayerDrawView'
import type {
	AppView,
	GameSettings,
	HostSession,
	PlayerInfo,
	PlayerSession,
	UserRole,
	ChatMessage,
	RoundResultPlayer,
	FinalResultPlayer,
} from './types/game'
import { MenuView } from './views/MenuView'
import { HostLobbyView } from './views/HostLobbyView'
import { PlayerMenuView } from './views/PlayerMenuView'
import { PlayerRoomView } from './views/PlayerRoomView'
import { PlayerGuessView } from './views/PlayerGuessView'
import { HostGameView } from './views/HostGameView'
import { HostResultsView } from './views/HostResultsView'
import { NoticeHost } from './views/NoticeHost'
import { showNotice } from './hooks/notice'
import { playSound } from './hooks/sounds'
import { SoundToggle } from './views/SoundToggle'

function resolveRouteFromLocation(): {
	view: AppView
	roomId: string | null
	role: UserRole | null
} {
	const params = new URLSearchParams(window.location.search)
	const roomId = params.get('id')
	const pathname = window.location.pathname.toLowerCase()

	if (pathname.startsWith('/host-room')) {
		window.history.replaceState({}, '', '/host')
		return { view: 'menu', roomId: null, role: null }
	}

	if (pathname.startsWith('/host')) {
		return { view: 'menu', roomId: null, role: null }
	}

	if (roomId && pathname.includes('room')) {
		return { view: 'player', roomId, role: 'player' }
	}

	// Domyślny widok (/) — ekran gracza do wpisania PIN-u (jak kahoot.it)
	return { view: 'player', roomId: null, role: null }
}

export function App() {
	const [initialRoute] = useState(() => resolveRouteFromLocation())
	const [currentView, setCurrentView] = useState<AppView>(initialRoute.view)
	const [authUser, setAuthUser] = useState<AuthHostProfile | null>(null)
	const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true)
	const [hostData, setHostData] = useState<HostSession | null>(null)
	const [playerData, setPlayerData] = useState<PlayerSession | null>(null)
	const [roomCode, setRoomCode] = useState<string | null>(initialRoute.roomId)
	const [userRole, setUserRole] = useState<UserRole | null>(initialRoute.role)
	const [connectedPlayers, setConnectedPlayers] = useState<PlayerInfo[]>([])
	const [currentDrawer, setCurrentDrawer] = useState<string | null>(null)
	const [wordOptions, setWordOptions] = useState<string[]>([])
	const [roundTimeLeft, setRoundTimeLeft] = useState<number>(0)
	const [isRoundActive, setIsRoundActive] = useState(false)
	const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
	const [currentRound, setCurrentRound] = useState<number>(1)
	const [maxRounds, setMaxRounds] = useState<number>(3)
	const [playerRoundEndWord, setPlayerRoundEndWord] = useState<string | null>(null)
	const [lastSettings, setLastSettings] = useState<
		{ maxRounds: number; roundTime: number; customWords: string[] } | undefined
	>(undefined)

	const authUserRef = useRef<AuthHostProfile | null>(null)
	authUserRef.current = authUser
	const userRoleRef = useRef<UserRole | null>(null)
	userRoleRef.current = userRole
	const playerNicknameRef = useRef('')
	playerNicknameRef.current = playerData?.nickname || ''
	const roundStartedRef = useRef(false)

	// Globalna reakcja na wygaśnięcie sesji JWT (HTTP 401 z apiFetch)
	useEffect(() => {
		registerUnauthorizedHandler(() => {
			const hadSession = Boolean(authUserRef.current || getStoredAuthToken())
			clearStoredAuthToken()
			authUserRef.current = null
			setAuthUser(null)
			if (!hadSession) return

			logger.warn('Sesja Hosta wygasła (HTTP 401).', { component: 'App' })
			showNotice('Twoja sesja wygasła — zaloguj się ponownie.', {
				title: 'Sesja wygasła',
				type: 'info',
			})
		})
	}, [])

	// Przywracanie sesji Hosta z localStorage przy uruchomieniu / odświeżeniu strony
	useEffect(() => {
		let active = true
		fetchCurrentHostRequest()
			.then(profile => {
				if (!active) return
				setAuthUser(profile)
			})
			.catch(err => {
				if (!active) return
				logger.error('Nie udało się przywrócić sesji Hosta.', {
					component: 'App',
					stack: err instanceof Error ? err.stack : undefined,
				})
				setAuthUser(null)
			})
			.finally(() => {
				if (!active) return
				setIsAuthLoading(false)
			})
		return () => {
			active = false
		}
	}, [])

	// Obsługa przycisków Wstecz / Dalej w przeglądarce między '/' a '/host'
	useEffect(() => {
		const handlePopState = () => {
			const route = resolveRouteFromLocation()
			setRoomCode(route.roomId)
			setUserRole(route.role)
			setHostData(null)
			setPlayerData(null)
			setConnectedPlayers([])
			setCurrentView(route.view)
		}
		window.addEventListener('popstate', handlePopState)
		return () => window.removeEventListener('popstate', handlePopState)
	}, [])

	useEffect(() => {
		const handleRoundEnd = (e: Event) => {
			const detail = (
				e as CustomEvent<{
					word?: string
					currentRound?: number
					maxRounds?: number
					leaderboard?: RoundResultPlayer[]
				}>
			).detail

			setIsRoundActive(false)
			if (typeof detail?.currentRound === 'number') setCurrentRound(detail.currentRound)
			if (typeof detail?.maxRounds === 'number') setMaxRounds(detail.maxRounds)

			if (detail?.leaderboard && Array.isArray(detail.leaderboard)) {
				setConnectedPlayers(prev =>
					prev.map(p => {
						const entry = detail.leaderboard!.find(item => item.nickname === p.nickname)
						return entry ? { ...p, points: entry.score } : p
					}),
				)
			}

			if (userRoleRef.current === 'player') {
				setPlayerRoundEndWord(detail?.word || '')
			}
		}

		const handleGameOver = (e: Event) => {
			const detail = (e as CustomEvent<{ leaderboard?: FinalResultPlayer[] }>).detail
			setIsRoundActive(false)
			setPlayerRoundEndWord(null)

			if (detail?.leaderboard && Array.isArray(detail.leaderboard)) {
				setConnectedPlayers(prev =>
					prev.map(p => {
						const entry = detail.leaderboard!.find(item => item.nickname === p.nickname)
						return entry ? { ...p, points: entry.score } : p
					}),
				)
			}

			setCurrentView(userRoleRef.current === 'host' ? 'hostResults' : 'playerRoom')
		}

		const handleBackToLobbyEvent = () => {
			setCurrentRound(1)
			setChatMessages([])
			setCurrentDrawer(null)
			setWordOptions([])
			setIsRoundActive(false)
			setRoundTimeLeft(0)
			setPlayerRoundEndWord(null)
			setConnectedPlayers(prev => prev.map(p => ({ ...p, points: 0, isGuessed: false, isDrawer: false })))
			setCurrentView(userRoleRef.current === 'host' ? 'host' : 'playerRoom')
		}

		const handleDrawerQuit = (e: Event) => {
			const detail = (e as CustomEvent<{ nickname?: string }>).detail
			setChatMessages(prev => [
				...prev,
				{
					id: Date.now() + Math.random(),
					nickname: 'System',
					text: `Rysownik ${detail?.nickname || ''} opuścił pokój.`,
					type: 'system',
				},
			])
			showNotice(`Rysownik ${detail?.nickname || ''} opuścił pokój — runda została zakończona.`, {
				title: 'Koniec tury',
				type: 'info',
			})
		}

		window.addEventListener('round-end', handleRoundEnd)
		window.addEventListener('game-over', handleGameOver)
		window.addEventListener('back-to-lobby', handleBackToLobbyEvent)
		window.addEventListener('drawer-quit', handleDrawerQuit)
		return () => {
			window.removeEventListener('round-end', handleRoundEnd)
			window.removeEventListener('game-over', handleGameOver)
			window.removeEventListener('back-to-lobby', handleBackToLobbyEvent)
			window.removeEventListener('drawer-quit', handleDrawerQuit)
		}
	}, [])

	useEffect(() => {
		const handleChooseWord = (e: Event) => {
			const detail = (e as CustomEvent<{ words?: string[]; currentRound?: number; maxRounds?: number } | string[]>)
				.detail
			const words = Array.isArray(detail) ? detail : detail?.words || []

			roundStartedRef.current = false
			setPlayerRoundEndWord(null)
			setCurrentDrawer(playerData?.nickname || 'Ja')
			setWordOptions(words)
			setIsRoundActive(false)

			if (!Array.isArray(detail)) {
				if (typeof detail?.currentRound === 'number') setCurrentRound(detail.currentRound)
				if (typeof detail?.maxRounds === 'number') setMaxRounds(detail.maxRounds)
			}

			setChatMessages([])
			setConnectedPlayers(prev => prev.map(p => ({ ...p, isGuessed: false })))
		}

		const handleWaitingForWord = (e: Event) => {
			const detail = (e as CustomEvent<{ drawer?: string; currentRound?: number; maxRounds?: number } | string>).detail
			const drawer = typeof detail === 'string' ? detail : detail?.drawer

			roundStartedRef.current = false
			setPlayerRoundEndWord(null)
			if (drawer) {
				setCurrentDrawer(drawer)
			}
			setWordOptions([])
			setIsRoundActive(false)

			if (typeof detail === 'object' && detail !== null) {
				if (typeof detail.currentRound === 'number') setCurrentRound(detail.currentRound)
				if (typeof detail.maxRounds === 'number') setMaxRounds(detail.maxRounds)
			}

			setChatMessages([
				{
					id: Date.now() + Math.random(),
					nickname: 'System',
					text: `${drawer || 'Rysownik'} wybiera teraz słowo...`,
					type: 'system',
				},
			])
			setConnectedPlayers(prev => prev.map(p => ({ ...p, isGuessed: false })))
		}

		const handleTimeLeft = (e: Event) => {
			const time = (e as CustomEvent<number>).detail
			if (!roundStartedRef.current) {
				setChatMessages([
					{
						id: Date.now() + Math.random(),
						nickname: 'System',
						text: 'Rysowanie rozpoczęte! Zgadujcie hasło.',
						type: 'system',
					},
				])
				setConnectedPlayers(prev => prev.map(p => ({ ...p, isGuessed: false })))
				if (userRoleRef.current === 'host') playSound('start')
			} else if (userRoleRef.current === 'host' && time > 0 && time <= 10) {
				playSound('tick')
			}
			roundStartedRef.current = true
			setRoundTimeLeft(time)
			setIsRoundActive(true)
		}

		const handleGuessMiss = (e: Event) => {
			const detail = (e as CustomEvent<{ nickname: string; guessWord: string }>).detail
			setChatMessages(prev => [
				...prev,
				{ id: Date.now() + Math.random(), nickname: detail.nickname, text: detail.guessWord, type: 'miss' },
			])
		}

		const handleGuessAlmost = (e: Event) => {
			const detail = (e as CustomEvent<{ nickname: string; guessWord: string }>).detail
			setChatMessages(prev => [
				...prev,
				{ id: Date.now() + Math.random(), nickname: detail.nickname, text: detail.guessWord, type: 'almost' },
			])
		}

		window.addEventListener('choose-word', handleChooseWord)
		window.addEventListener('waiting-for-word', handleWaitingForWord)
		window.addEventListener('time-left', handleTimeLeft)
		window.addEventListener('guess-miss', handleGuessMiss)
		window.addEventListener('guess-almost', handleGuessAlmost)

		return () => {
			window.removeEventListener('choose-word', handleChooseWord)
			window.removeEventListener('waiting-for-word', handleWaitingForWord)
			window.removeEventListener('time-left', handleTimeLeft)
			window.removeEventListener('guess-miss', handleGuessMiss)
			window.removeEventListener('guess-almost', handleGuessAlmost)
		}
	}, [playerData?.nickname])

	const handleLobbyUpdate = useCallback(
		(players: PlayerInfo[]) => {
			setConnectedPlayers(prev =>
				players.map(sp => {
					const existing = prev.find(p => p.nickname === sp.nickname)
					return {
						...sp,
						avatar: sp.avatar || existing?.avatar || '',
						isGuessed: existing?.isGuessed ?? false,
						isDrawer: existing?.isDrawer ?? false,
					}
				}),
			)
			setCurrentView(prevView => {
				if (prevView === 'player' && roomCode) {
					window.history.pushState({}, '', `/room?id=${roomCode}`)
					return 'playerRoom'
				}
				return prevView
			})
		},
		[roomCode],
	)

	const handleGameStarted = useCallback(() => {
		setCurrentRound(1)
		setPlayerRoundEndWord(null)
		setChatMessages([])
		setConnectedPlayers(prev => prev.map(p => ({ ...p, points: 0, isGuessed: false, isDrawer: false })))
		setCurrentView(userRole === 'host' ? 'hostGame' : 'playerGuess')
	}, [userRole])

	const handlePlayerGuessed = useCallback((nickname: string, earnedPoints: number, totalPoints?: number) => {
		if (userRoleRef.current === 'host' || nickname === playerNicknameRef.current) {
			playSound('correct')
		}
		setConnectedPlayers(prev =>
			prev.map(p =>
				p.nickname === nickname
					? {
							...p,
							isGuessed: true,
							points: typeof totalPoints === 'number' ? totalPoints : p.points + earnedPoints,
						}
					: p,
			),
		)
		setChatMessages(prev => [
			...prev,
			{
				id: Date.now() + Math.random(),
				nickname,
				text: `${nickname} odgadł(a) hasło!`,
				type: 'correct',
			},
		])
	}, [])

	const resetToEntryScreen = useCallback(() => {
		const wasHost = userRoleRef.current === 'host' || window.location.pathname.toLowerCase().startsWith('/host')

		setRoomCode(null)
		setUserRole(null)
		setHostData(null)
		setPlayerData(null)
		setConnectedPlayers([])

		if (wasHost) {
			window.history.pushState({}, '', '/host')
			setCurrentView('menu')
		} else {
			window.history.pushState({}, '', '/')
			setCurrentView('player')
		}
	}, [])

	const switchToPlayerHome = useCallback(() => {
		setRoomCode(null)
		setUserRole(null)
		setHostData(null)
		setPlayerData(null)
		setConnectedPlayers([])
		window.history.pushState({}, '', '/')
		setCurrentView('player')
	}, [])

	const { sendPacket, closeSocket } = useGameSocket({
		roomCode,
		userRole,
		playerData,
		onLobbyUpdate: handleLobbyUpdate,
		onGameStarted: handleGameStarted,
		onPlayerGuessed: handlePlayerGuessed,
		onUnexpectedDisconnect: () => {
			logger.warn('Nieoczekiwane rozłączenie z pokojem WebSocket.', {
				component: 'App',
				data: { role: userRoleRef.current, roomCode },
			})
			resetToEntryScreen()
			showNotice('Utracono połączenie z pokojem.', { title: 'Rozłączono', type: 'info' })
		},
		onRoomError: (code, message) => {
			logger.warn(`Błąd pokoju WebSocket: ${code} — ${message}`, {
				component: 'App',
				data: { code, role: userRoleRef.current, roomCode },
			})

			if (code === 'HOST_LEFT') {
				closeSocket()
				resetToEntryScreen()
				showNotice(message, { title: 'Pokój zamknięty', type: 'info' })
				return
			}

			showNotice(message, {
				title: code === 'NOT_ENOUGH_PLAYERS' ? 'Koniec gry' : 'Uwaga!',
				type: code === 'NOT_ENOUGH_PLAYERS' ? 'info' : 'error',
			})
			if (code === 'ROOM_NOT_FOUND' || code === 'ROOM_EXISTS' || code === 'GAME_IN_PROGRESS') {
				closeSocket()
				setRoomCode(null)
				setUserRole(null)
			}
		},
	})

	const handleLeaveRoom = useCallback(() => {
		if (userRoleRef.current === 'host' && roomCode) {
			logger.info('Host zamyka pokój.', { component: 'App', data: { roomCode } })
			void closeRoomRequest(roomCode)
		}
		closeSocket()
		resetToEntryScreen()
	}, [closeSocket, resetToEntryScreen, roomCode])

	const handleAccountLogout = useCallback(() => {
		if (userRoleRef.current === 'host' && roomCode) {
			void closeRoomRequest(roomCode)
		}
		clearStoredAuthToken()
		authUserRef.current = null
		setAuthUser(null)
		closeSocket()
		setRoomCode(null)
		setUserRole(null)
		setHostData(null)
		setConnectedPlayers([])
		window.history.pushState({}, '', '/host')
		setCurrentView('menu')
		logger.info('Wylogowano z konta Hosta.', { component: 'App' })
		showNotice('Wylogowano z konta Hosta.', { title: 'Wylogowano', type: 'info' })
	}, [closeSocket, roomCode])

	const handleHostCreateRoom = async (username: string, avatar: string) => {
		const effectiveName = authUser?.email || username
		try {
			const { pin } = await createRoomRequest(effectiveName)

			setHostData({ username: effectiveName, avatar })
			setRoomCode(pin)
			setUserRole('host')
			logger.info('Utworzono pokój gry.', { component: 'App', data: { pin } })

			window.history.pushState({}, '', `/host-room?id=${pin}`)
			setCurrentView('host')
		} catch (err) {
			logger.error('Nie udało się utworzyć pokoju.', {
				component: 'App',
				stack: err instanceof Error ? err.stack : undefined,
			})
			showNotice('Nie udało się utworzyć pokoju. Spróbuj ponownie.', {
				title: 'Błąd',
				type: 'error',
			})
		}
	}

	const handleStartGame = (settings: GameSettings) => {
		const { customWords, ...packet } = settings
		setLastSettings({
			maxRounds: settings.maxRounds,
			roundTime: settings.roundTime,
			customWords: customWords ?? [],
		})
		setMaxRounds(settings.maxRounds)
		setCurrentRound(1)
		setChatMessages([])
		setConnectedPlayers(prev => prev.map(p => ({ ...p, points: 0, isGuessed: false, isDrawer: false })))
		sendPacket('START_GAME', packet)
	}

	const handleBackToLobby = () => {
		sendPacket('BACK_TO_LOBBY', {})
		setCurrentRound(1)
		setChatMessages([])
		setCurrentDrawer(null)
		setWordOptions([])
		setIsRoundActive(false)
		setRoundTimeLeft(0)
		setPlayerRoundEndWord(null)
		setConnectedPlayers(prev => prev.map(p => ({ ...p, points: 0, isGuessed: false, isDrawer: false })))
		setCurrentView('host')
	}

	const handleKickPlayer = (nickname: string) => {
		sendPacket('KICK_PLAYER', { nickname })
		setConnectedPlayers(prev => prev.filter(p => p.nickname !== nickname))
	}

	useEffect(() => {
		const handleKicked = () => {
			if (userRoleRef.current !== 'player') return
			handleLeaveRoom()
			showNotice('Host usunął Cię z pokoju.', { title: 'Wyrzucono' })
		}
		window.addEventListener('kicked', handleKicked)
		return () => window.removeEventListener('kicked', handleKicked)
	}, [handleLeaveRoom])

	const hasLocalPlayerGuessed = connectedPlayers.find(p => p.nickname === playerData?.nickname)?.isGuessed || false

	return (
		<>
			<ConnectionBanner />

			<ErrorBoundary onReset={handleLeaveRoom}>
				{currentView === 'menu' && (
					<MenuView
						authUser={authUser}
						isAuthLoading={isAuthLoading}
						onAuthSuccess={user => setAuthUser(user)}
						onAccountLogout={handleAccountLogout}
						onHOST={(username, avatar) => handleHostCreateRoom(username, avatar)}
						onSwitchToPlayer={switchToPlayerHome}
					/>
				)}

				{currentView === 'host' && hostData && roomCode && (
					<HostLobbyView
						sendPacket={sendPacket}
						username={hostData.username}
						selectedAvatar={hostData.avatar}
						players={connectedPlayers}
						roomCode={roomCode}
						onStartGame={handleStartGame}
						initialSettings={lastSettings}
						onKickPlayer={handleKickPlayer}
						onLogout={handleLeaveRoom}
					/>
				)}

				{currentView === 'player' && (
					<PlayerMenuView
						initialRoomCode={roomCode || ''}
						selectedAvatar={playerData?.avatar || ''}
						onJoinLobby={(code, nickname, avatar) => {
							setRoomCode(code)
							setPlayerData({ nickname, avatar })
							setUserRole('player')
						}}
						onBack={handleLeaveRoom}
					/>
				)}

				{currentView === 'playerRoom' && playerData && roomCode && (
					<PlayerRoomView
						roomCode={roomCode}
						nickname={playerData.nickname}
						avatar={playerData.avatar}
						players={connectedPlayers}
						onLeave={handleLeaveRoom}
					/>
				)}

				{currentView === 'playerGuess' &&
					playerData &&
					roomCode &&
					(playerRoundEndWord !== null ? (
						<div className='menu player-screen' style={{ textAlign: 'center', padding: '40px' }}>
							<h2>Koniec tury!</h2>
							<p style={{ fontSize: '24px', margin: '16px 0' }}>
								Hasło to: <strong style={{ color: '#ffd800' }}>{playerRoundEndWord}</strong>
							</p>
							<p style={{ color: '#aaa', fontSize: '18px' }}>Oczekiwanie na przejście dalej przez Hosta...</p>
						</div>
					) : !currentDrawer ? (
						<div className='menu' style={{ textAlign: 'center', padding: '40px' }}>
							<h2>Ładowanie tury...</h2>
							<p style={{ color: '#aaa', fontSize: '20px', marginTop: '15px' }}>Maszyna losująca wybiera rysownika...</p>
						</div>
					) : currentDrawer === playerData.nickname ? (
						<PlayerDrawView
							nickname={playerData.nickname}
							wordOptions={wordOptions}
							isRoundActive={isRoundActive}
							sendPacket={sendPacket}
						/>
					) : (
						<PlayerGuessView
							currentDrawer={currentDrawer}
							isRoundActive={isRoundActive}
							hasGuessed={hasLocalPlayerGuessed}
							sendPacket={sendPacket}
						/>
					))}

				{currentView === 'hostGame' && hostData && roomCode && (
					<HostGameView
						roomCode={roomCode}
						nickname={hostData.username}
						avatar={hostData.avatar}
						players={connectedPlayers}
						currentDrawer={currentDrawer}
						isRoundActive={isRoundActive}
						timeLeft={roundTimeLeft}
						chatMessages={chatMessages}
						currentRound={Math.max(1, currentRound)}
						maxRounds={maxRounds}
						sendPacket={sendPacket}
						onLeave={handleLeaveRoom}
					/>
				)}

				{currentView === 'hostResults' && <HostResultsView players={connectedPlayers} onBack={handleBackToLobby} />}
			</ErrorBoundary>

			{userRole === 'host' && currentView !== 'menu' && <SoundToggle />}

			<NoticeHost />
		</>
	)
}