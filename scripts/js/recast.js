let codeLeague = "PNAL4RJN";
let seasonNum = undefined;
let cleanName = undefined;
let seasonNumChoice = undefined;
let nbPlayers = 8;
let nbDivisionsForSeason = 2;

let poolPlayersMPGLigue1 = [];
let poolPlayersMPGLigue2 = [];
let poolPlayersMpgStatsLigue1 = new Map();
let poolPlayersMpgStatsLigue1ByK = new Map();
let poolPlayersMpgStatsLigue2 = new Map();
let poolPlayersMpgStatsLigue2ByK = new Map();
let season_fr1 = undefined;
let datesJourneesMap = undefined;

let teamsOfDivision = [[]];
let liveStandings = [[]];
let calendarDiv = [[]];
let divisions = [];
let bonusesRules = [];
let mercatos = [[]];
let baseBonusDetails = new Map();

let pairNumSelected = 1;

let dataLeague;
const historicalDivisionMatchesCache = new Map();

let showAddons = false; // Indique si les buteurs et badges doivent être affichés dans le calendrier de la Ligue MPG

const isMobileWindow = window.matchMedia('(max-width: 768px)').matches || /Mobi/i.test(window.navigator.userAgent);

let shirtPreviewDialog;
let teamProfileDialog;

function openShirtPreview(imageUrl, teamName) {
    if (!shirtPreviewDialog) {
        shirtPreviewDialog = document.createElement('dialog');
        shirtPreviewDialog.className = 'shirt-preview-dialog';
        shirtPreviewDialog.innerHTML = `
            <div class="shirt-preview-content">
                <button class="shirt-preview-close" type="button" aria-label="Fermer">×</button>
                <h2 class="shirt-preview-title"></h2>
                <img class="shirt-preview-image">
            </div>
        `;
        document.body.appendChild(shirtPreviewDialog);
        shirtPreviewDialog.querySelector('.shirt-preview-close').addEventListener('click', () => shirtPreviewDialog.close());
        shirtPreviewDialog.addEventListener('click', event => {
            if (event.target === shirtPreviewDialog) shirtPreviewDialog.close();
        });
    }

    shirtPreviewDialog.querySelector('.shirt-preview-title').textContent = `Maillot de ${teamName}`;
    const previewImage = shirtPreviewDialog.querySelector('.shirt-preview-image');
    previewImage.src = imageUrl;
    previewImage.alt = `Maillot de ${teamName}`;
    shirtPreviewDialog.showModal();
}

function getTeamManagerName(team, divisionNumber) {
    const knownName = farmersPlayers().get(team.MPGuserId)?.name;
    if (knownName) return knownName;

    return dataLeague?.divisions
        ?.find(division => String(division.seasonNum) === String(seasonNum) && division.divisionNum === divisionNumber)
        ?.teams?.find(leagueTeam => leagueTeam.teamNum === team.teamNum)
        ?.user?.name || 'Manager inconnu';
}

function getTimelineMatchStats(entry) {
    const goalsFor = (entry.G || []).reduce((sum, goal) => (
        sum + Object.values(goal || {}).reduce((goalSum, value) => goalSum + (Number(value) || 0), 0)
    ), 0) + (entry.M?.length || 0);

    return {
        goalsFor,
        goalsAgainst: (Number(entry.g) || 0) + (Number(entry.m) || 0),
        isHome: entry.S === 'H'
    };
}

function fetchHistoricalDivisionMatches(division) {
    const divisionSeason = String(division.seasonNum);
    const divisionNumber = Number(division.divisionNum);
    const currentSeasonTeams = divisionSeason === String(seasonNum)
        ? matches[divisionNumber - 1]?.division?.teams
        : null;
    if (currentSeasonTeams) return Promise.resolve(currentSeasonTeams);

    const cacheKey = `${codeLeague}_${divisionSeason}_${divisionNumber}`;
    if (!historicalDivisionMatchesCache.has(cacheKey)) {
        const url = `https://api.mpgstats.fr/mpgleague/matches/${codeLeague}_${divisionSeason}_${divisionNumber}`;
        const request = fetch(url).then(async response => {
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const data = await response.json();
            if (!Array.isArray(data?.division?.teams)) {
                throw new Error('Données de matchs absentes');
            }
            return data.division.teams;
        }).catch(error => {
            historicalDivisionMatchesCache.delete(cacheKey);
            throw new Error(
                `Saison ${divisionSeason}, division ${divisionNumber} : ${error.message}`,
                { cause: error }
            );
        });
        historicalDivisionMatchesCache.set(cacheKey, request);
    }

    return historicalDivisionMatchesCache.get(cacheKey);
}

async function loadLeagueMatchHistory() {
    const divisionsToLoad = Array.from(new Map(
        (dataLeague?.divisions || []).map(division => [
            `${division.seasonNum}_${division.divisionNum}`,
            division
        ])
    ).values());
    const results = await Promise.allSettled(divisionsToLoad.map(async division => ({
        division,
        teams: await fetchHistoricalDivisionMatches(division)
    })));

    return {
        divisions: results
            .filter(result => result.status === 'fulfilled')
            .map(result => result.value),
        errors: results
            .filter(result => result.status === 'rejected')
            .map(result => result.reason)
    };
}

function openTeamProfile(team, divisionNumber, rank, divisionTeams) {
    if (!teamProfileDialog) {
        teamProfileDialog = document.createElement('dialog');
        teamProfileDialog.className = 'team-profile-dialog';

        const panel = document.createElement('div');
        panel.className = 'team-profile-panel';

        const closeButton = document.createElement('button');
        closeButton.className = 'team-profile-close';
        closeButton.type = 'button';
        closeButton.setAttribute('aria-label', 'Fermer la fiche équipe');
        closeButton.textContent = '×';
        closeButton.addEventListener('click', () => teamProfileDialog.close());

        const content = document.createElement('div');
        content.className = 'team-profile-content';
        panel.append(closeButton, content);
        teamProfileDialog.appendChild(panel);
        teamProfileDialog.addEventListener('click', event => {
            if (event.target === teamProfileDialog) teamProfileDialog.close();
        });
        document.body.appendChild(teamProfileDialog);
    }

    const content = teamProfileDialog.querySelector('.team-profile-content');
    const title = document.createElement('h2');
    title.id = 'team-profile-title';
    title.textContent = team.name;
    teamProfileDialog.setAttribute('aria-labelledby', title.id);

    const manager = document.createElement('p');
    manager.className = 'team-profile-manager';
    manager.textContent = `Manager : ${getTeamManagerName(team, divisionNumber)}`;

    const formatGoalStat = (value, singularLabel, pluralLabel) => {
        if (value === null || value === undefined || value === '') return `— ${pluralLabel}`;
        const number = Number(value);
        if (!Number.isFinite(number)) return `— ${pluralLabel}`;
        return `${number} ${number === 1 ? singularLabel : pluralLabel}`;
    };

    const stats = document.createElement('dl');
    stats.className = 'team-profile-stats';
    const statEntries = [
        ['Classement', `#${rank}`],
        ['Points', team.points ?? '—'],
        ['Victoires / nuls / défaites', `${team.win ?? 0} / ${team.draw ?? 0} / ${team.loss ?? 0}`],
        ['Matchs joués', (team.timeline || []).filter(Boolean).length],
        ['Buts réels', `${formatGoalStat(team.realGP, 'marqué', 'marqués')}<br/>${formatGoalStat(team.realGC, 'encaissé', 'encaissés')}`],
        ['Buts MPG', `${formatGoalStat(team.MPGGP, 'marqué', 'marqués')}<br/>${formatGoalStat(team.MPGGC, 'encaissé', 'encaissés')}`]
    ];
    statEntries.forEach(([label, value]) => {
        const item = document.createElement('div');
        const term = document.createElement('dt');
        term.textContent = label;
        const description = document.createElement('dd');
        description.innerHTML = String(value);
        item.append(term, description);
        stats.appendChild(item);
    });

    const nextMatchSection = document.createElement('section');
    nextMatchSection.className = 'team-profile-section';
    const nextMatchTitle = document.createElement('h3');
    nextMatchTitle.textContent = 'Prochain match';
    nextMatchSection.appendChild(nextMatchTitle);
    const divisionIndex = divisionNumber - 1;
    const upcoming = (calendarDiv[divisionIndex] || []).flatMap(day => {
        if (day.isPlayed) return [];
        return (day.matches || [])
            .filter(match => [match[0], match[1]].some(teamNum => String(teamNum) === String(team.teamNum)))
            .map(match => ({ day, match }));
    })[0];
    const nextMatch = document.createElement('p');
    if (upcoming) {
        const [homeNum, awayNum] = upcoming.match;
        const isHome = String(homeNum) === String(team.teamNum);
        const opponentNum = isHome ? awayNum : homeNum;
        const opponent = divisionTeams.find(item => String(item.teamNum) === String(opponentNum));
        const gameWeek = upcoming.day.gameWeek ?? upcoming.day.realGameWeek;

        const svgPath = isHome ? './img/svg/home.svg' : './img/svg/away.svg';
        const svgMatch = _svgCache.get(svgPath);

        nextMatch.innerHTML = `Journée ${gameWeek ?? '—'} : ${svgMatch} ${opponent?.name || 'Adversaire inconnu'}`;
    } else {
        nextMatch.textContent = 'Aucun match à venir.';
    }
    nextMatchSection.appendChild(nextMatch);

    const playedTimeline = (team.timeline || [])
        .map((entry, index) => entry ? { entry, gameWeek: index + 1 } : null)
        .filter(Boolean);
    const getOpponentName = entry => (
        divisionTeams.find(item => String(item.id) === String(entry.o))?.name || 'Adversaire inconnu'
    );
    const createMatchItem = ({ entry, gameWeek }, opponentName) => {
        const { goalsFor, goalsAgainst, isHome } = getTimelineMatchStats(entry);
        const item = document.createElement('li');
        const day = document.createElement('span');
        day.textContent = `J${gameWeek}`;
        const matchup = document.createElement('span');
        const svgPath = isHome ? './img/svg/home.svg' : './img/svg/away.svg';
        const svgMatch = _svgCache.get(svgPath);
        matchup.innerHTML = `${svgMatch} ${opponentName}`;
        const matchScore = document.createElement('strong');
        matchScore.textContent = isHome
            ? `${goalsFor} - ${goalsAgainst}`
            : `${goalsAgainst} - ${goalsFor}`;
        const result = document.createElement('span');
        const resultLabel = entry.r === 'W' ? 'V' : entry.r === 'D' ? 'N' : entry.r === 'L' ? 'D' : '—';
        const resultClass = entry.r === 'W' ? 'win' : entry.r === 'D' ? 'draw' : entry.r === 'L' ? 'loss' : 'unknown';
        result.className = `team-profile-result team-profile-result-${resultClass}`;
        result.textContent = resultLabel;
        item.append(day, matchup, matchScore, result);
        return item;
    };

    const headToHeadSection = document.createElement('section');
    headToHeadSection.className = 'team-profile-section';
    const headToHeadTitle = document.createElement('h3');
    headToHeadTitle.textContent = 'Historique des confrontations';
    headToHeadSection.appendChild(headToHeadTitle);

    const headToHeadControls = document.createElement('div');
    headToHeadControls.className = 'team-head-to-head-controls';
    const opponentLabel = document.createElement('label');
    opponentLabel.htmlFor = 'teamHeadToHeadOpponent';
    opponentLabel.textContent = 'Sélection du manager adverse';
    const opponentSelect = document.createElement('select');
    opponentSelect.id = 'teamHeadToHeadOpponent';
    opponentSelect.className = 'division-pair-select team-head-to-head-select';
    const opponents = divisionTeams.filter(item => (
        String(item.id) !== String(team.id) && item.MPGuserId != null
    ));
    opponents.forEach(opponent => {
        const option = document.createElement('option');
        option.value = String(opponent.MPGuserId);
        option.textContent = `${opponent.name} · 0 match`;
        opponentSelect.appendChild(option);
    });
    headToHeadControls.append(opponentLabel, opponentSelect);
    headToHeadSection.appendChild(headToHeadControls);

    const headToHeadStatus = document.createElement('p');
    headToHeadStatus.className = 'team-head-to-head-status';
    headToHeadStatus.setAttribute('role', 'status');
    headToHeadStatus.textContent = 'Chargement des confrontations sur toutes les saisons…';
    headToHeadSection.appendChild(headToHeadStatus);

    const headToHeadResult = document.createElement('div');
    headToHeadResult.className = 'team-head-to-head-result';
    headToHeadResult.setAttribute('aria-live', 'polite');
    headToHeadSection.appendChild(headToHeadResult);

    const currentManagerId = String(team.MPGuserId ?? '');
    const currentSeasonMatches = playedTimeline.flatMap(match => {
        const opponent = divisionTeams.find(item => String(item.id) === String(match.entry.o));
        if (!opponent?.MPGuserId) return [];
        return [{
            ...match,
            seasonNum: Number(seasonNum),
            divisionNum: divisionNumber,
            opponentManagerId: String(opponent.MPGuserId),
            opponentName: opponent.name
        }];
    });
    let headToHeadMatches = currentSeasonMatches;

    const renderHeadToHead = () => {
        const opponent = opponents.find(item => String(item.MPGuserId) === opponentSelect.value);
        if (!opponent) {
            const empty = document.createElement('p');
            empty.textContent = 'Aucun autre manager disponible dans cette division.';
            headToHeadResult.replaceChildren(empty);
            return;
        }

        const matchesAgainstOpponent = headToHeadMatches
            .filter(match => match.opponentManagerId === String(opponent.MPGuserId))
            .sort((first, second) => (
                second.seasonNum - first.seasonNum
                || second.gameWeek - first.gameWeek
                || second.divisionNum - first.divisionNum
            ));
        if (matchesAgainstOpponent.length === 0) {
            const empty = document.createElement('p');
            empty.textContent = `Aucune confrontation enregistrée contre ${opponent.name}.`;
            headToHeadResult.replaceChildren(empty);
            return;
        }

        const record = matchesAgainstOpponent.reduce((summary, { entry }) => {
            const stats = getTimelineMatchStats(entry);
            summary.played++;
            summary.wins += entry.r === 'W' ? 1 : 0;
            summary.draws += entry.r === 'D' ? 1 : 0;
            summary.losses += entry.r === 'L' ? 1 : 0;
            summary.goalsFor += stats.goalsFor;
            summary.goalsAgainst += stats.goalsAgainst;
            return summary;
        }, { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 });

        const summary = document.createElement('dl');
        summary.className = 'team-profile-stats team-head-to-head-stats';
        [
            ['Matchs', record.played],
            ['Victoires', record.wins],
            ['Nuls', record.draws],
            ['Défaites', record.losses],
            ['Buts', `${record.goalsFor} - ${record.goalsAgainst}`]
        ].forEach(([label, value]) => {
            const item = document.createElement('div');
            const term = document.createElement('dt');
            term.textContent = label;
            const description = document.createElement('dd');
            description.textContent = String(value);
            item.append(term, description);
            summary.appendChild(item);
        });

        const matchList = document.createElement('ol');
        matchList.className = 'team-profile-form';
        matchesAgainstOpponent.forEach(match => {
            const matchItem = createMatchItem(match, match.opponentName || opponent.name);
            matchItem.firstElementChild.textContent = `S${match.seasonNum} · D${match.divisionNum} · J${match.gameWeek}`;
            matchList.appendChild(matchItem);
        });
        headToHeadResult.replaceChildren(summary, matchList);
    };

    opponentSelect.addEventListener('change', renderHeadToHead);
    const lastOpponent = playedTimeline.slice().reverse()
        .find(({ entry }) => opponents.some(item => String(item.id) === String(entry.o)));
    const lastOpponentTeam = lastOpponent
        && divisionTeams.find(item => String(item.id) === String(lastOpponent.entry.o));
    if (lastOpponentTeam?.MPGuserId) opponentSelect.value = String(lastOpponentTeam.MPGuserId);
    renderHeadToHead();

    if (!currentManagerId) {
        headToHeadStatus.textContent = 'Historique des saisons précédentes indisponible : identifiant du manager introuvable.';
    } else {
        loadLeagueMatchHistory().then(({ divisions: historicalDivisions, errors }) => {
            const allMatches = [];
            historicalDivisions.forEach(({ division: historicalDivision, teams }) => {
                const teamsById = new Map(teams.map(historicalTeam => [String(historicalTeam.id), historicalTeam]));
                teams.filter(historicalTeam => String(historicalTeam.MPGuserId) === currentManagerId)
                    .forEach(historicalTeam => {
                        (historicalTeam.timeline || []).forEach((entry, index) => {
                            if (!entry) return;
                            const historicalOpponent = teamsById.get(String(entry.o));
                            if (!historicalOpponent?.MPGuserId) return;
                            allMatches.push({
                                entry,
                                gameWeek: index + 1,
                                seasonNum: Number(historicalDivision.seasonNum),
                                divisionNum: Number(historicalDivision.divisionNum),
                                opponentManagerId: String(historicalOpponent.MPGuserId),
                                opponentName: historicalOpponent.name
                            });
                        });
                    });
            });
            headToHeadMatches = allMatches;

            opponents.forEach(opponent => {
                const count = allMatches.filter(match => (
                    match.opponentManagerId === String(opponent.MPGuserId)
                )).length;
                const option = Array.from(opponentSelect.options)
                    .find(item => item.value === String(opponent.MPGuserId));
                if (option) option.textContent = `${opponent.name} · ${count} ${count === 1 ? 'match' : 'matchs'}`;
            });

            headToHeadStatus.textContent = errors.length
                ? `Historique partiel : ${errors.length} division${errors.length === 1 ? '' : 's'} n'a${errors.length === 1 ? '' : 'ont'} pas pu être chargée${errors.length === 1 ? '' : 's'}.`
                : `Confrontations regroupées sur ${new Set(historicalDivisions.map(({ division }) => division.seasonNum)).size} saisons.`;
            errors.forEach(error => console.error('Erreur de chargement des confrontations historiques :', error));
            renderHeadToHead();
        });
    }

    const formSection = document.createElement('section');
    formSection.className = 'team-profile-section';
    const formTitle = document.createElement('h3');
    formTitle.textContent = 'Matchs joués cette saison';
    formSection.appendChild(formTitle);
    const formList = document.createElement('ol');
    formList.className = 'team-profile-form';
    const timeline = playedTimeline.slice().reverse();

    if (timeline.length === 0) {
        const empty = document.createElement('p');
        empty.textContent = 'Aucun résultat disponible.';
        formSection.appendChild(empty);
    } else {
        timeline.forEach(({ entry, gameWeek }) => {
            formList.appendChild(createMatchItem({ entry, gameWeek }, getOpponentName(entry)));
        });
        formSection.appendChild(formList);
    }

    content.replaceChildren(title, manager, stats, nextMatchSection, formSection, headToHeadSection);
    teamProfileDialog.showModal();
}

function initializeThemeToggle() {
    const themeToggle = document.getElementById('themeToggle');
    if (!themeToggle) return;

    const updateThemeToggle = () => {
        const isDarkMode = document.documentElement.dataset.theme === 'dark';
        const label = isDarkMode ? 'Activer le mode clair' : 'Activer le mode sombre';
        themeToggle.querySelector('span').textContent = isDarkMode ? '☀️' : '🌙';
        themeToggle.setAttribute('aria-label', label);
        themeToggle.title = label;
        themeToggle.setAttribute('aria-pressed', String(isDarkMode));
    };

    updateThemeToggle();
    themeToggle.addEventListener('click', () => {
        const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = nextTheme;
        updateThemeToggle();

        try {
            localStorage.setItem('mpg-board-theme', nextTheme);
        } catch (error) {
            console.warn('Impossible d’enregistrer la préférence de thème.', error);
        }
    });
}

initializeThemeToggle();

function displayTechnicalData() {
    const technicalElement = document.getElementById('technicalDiv');
    technicalElement.innerHTML = '';
    const spanELement = document.createElement('span');
    spanELement.innerHTML = `Largeur de la fenêtre : ${window.innerWidth}px`;
    spanELement.innerHTML += `<br/>`; 
    spanELement.innerHTML += `Hauteur de la fenêtre : ${window.innerHeight}px`;
    technicalElement.appendChild(spanELement);
}

function createBadgeImageElements(badgesOfDay) {
    const BADGE_URL_MAP = {
        'goldenNerfAllPlayers': 'https://s3.eu-west-1.amazonaws.com/image.mpg/Badge_Cheat_Code_275x275.png'
    };
    const URL_PREFIX = 'https://s3.eu-west-1.amazonaws.com/image.mpg/badges/';

    return badgesOfDay?.map(badge => {
        const urlImage = BADGE_URL_MAP[badge] || 
            `${URL_PREFIX}${badge.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase()}_v2.png`;
        
        return `<img title="${badge}" src="${urlImage}" width="34" height="34" style="vertical-align: middle;margin-top: 2px;">`;
    }).join('');
}

function getNextUnplayedMatchDay(divisionNumber) {
    return (calendarDiv[divisionNumber - 1] || []).find(day => (
        !day.isPlayed && day.matches?.some(match => Array.isArray(match) && match.length >= 2)
    ));
}

function renderSimulatedStandings(container, teams, matchesForDay, scoresByMatch) {
    const simulatedTeams = teams.map(team => ({
        team,
        points: Number(team.points) || 0,
        goalsFor: (Number(team.realGP) || 0) + (Number(team.MPGGP) || 0),
        goalsAgainst: (Number(team.realGC) || 0) + (Number(team.MPGGC) || 0)
    }));
    const teamsByNum = new Map(simulatedTeams.map(item => [String(item.team.teamNum), item]));

    matchesForDay.forEach(match => {
        const [homeNum, awayNum] = match;
        const score = scoresByMatch.get(`${homeNum}-${awayNum}`);
        const home = teamsByNum.get(String(homeNum));
        const away = teamsByNum.get(String(awayNum));
        if (!score || !home || !away) return;

        home.goalsFor += score.home;
        home.goalsAgainst += score.away;
        away.goalsFor += score.away;
        away.goalsAgainst += score.home;
        if (score.home > score.away) home.points += 3;
        else if (score.home < score.away) away.points += 3;
        else {
            home.points += 1;
            away.points += 1;
        }
    });

    simulatedTeams.sort((a, b) => (
        b.points - a.points
        || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
        || b.goalsFor - a.goalsFor
        || (Number(a.team.poolRank) || Infinity) - (Number(b.team.poolRank) || Infinity)
    ));

    const section = document.createElement('section');
    section.className = 'simulator-standings';
    const heading = document.createElement('h3');
    heading.textContent = 'Classement après la journée simulée';
    section.appendChild(heading);

    const table = document.createElement('table');
    table.className = 'classement-table simulator-table';
    const head = document.createElement('thead');
    const headerRow = document.createElement('tr');
    ['#', 'Équipe', 'Points', 'Diff.', 'Position actuelle'].forEach(label => {
        const th = document.createElement('th');
        th.textContent = label;
        headerRow.appendChild(th);
    });
    head.appendChild(headerRow);
    table.appendChild(head);

    const body = document.createElement('tbody');
    simulatedTeams.forEach((item, index) => {
        const row = document.createElement('tr');
        const rank = document.createElement('td');
        rank.textContent = String(index + 1);
        const name = document.createElement('td');
        name.textContent = item.team.name;
        const points = document.createElement('td');
        points.textContent = String(item.points);
        const difference = document.createElement('td');
        difference.textContent = String(item.goalsFor - item.goalsAgainst);
        const previousRank = document.createElement('td');
        previousRank.textContent = item.team.poolRank ? String(item.team.poolRank) : '—';
        row.append(rank, name, points, difference, previousRank);
        body.appendChild(row);
    });
    table.appendChild(body);
    section.appendChild(table);
    container.replaceChildren(section);
}

function renderNextMatchSimulator(divisionNumber) {
    const container = document.getElementById('simulatorContent');
    const divisionData = matches[divisionNumber - 1]?.division;
    const matchDay = getNextUnplayedMatchDay(divisionNumber);
    if (!container) return;

    if (!divisionData?.teams?.length) {
        container.textContent = 'Les données de cette division ne sont pas disponibles.';
        return;
    }
    if (!matchDay) {
        container.textContent = 'Aucune journée à venir pour cette division.';
        return;
    }

    const dayMatches = matchDay.matches.filter(match => Array.isArray(match) && match.length >= 2);
    const teamsByNum = new Map(divisionData.teams.map(team => [String(team.teamNum), team]));
    const stateKey = `${codeLeague}:${seasonNum}:${divisionNumber}:${matchDay.gameWeek}`;
    const savedScores = simulatorScores.get(stateKey) || new Map();
    const section = document.createElement('section');
    section.className = 'simulator-fixtures';
    const heading = document.createElement('h3');
    heading.textContent = `Journée ${matchDay.gameWeek ?? matchDay.realGameWeek ?? '—'}`;
    section.appendChild(heading);

    const form = document.createElement('form');
    form.className = 'simulator-form';
    dayMatches.forEach(([homeNum, awayNum]) => {
        const homeTeam = teamsByNum.get(String(homeNum));
        const awayTeam = teamsByNum.get(String(awayNum));
        if (!homeTeam || !awayTeam) return;

        const row = document.createElement('div');
        row.className = 'simulator-match';
        const homeName = document.createElement('span');
        homeName.className = 'simulator-team simulator-team-home';
        homeName.textContent = homeTeam.name;
        const homeScore = document.createElement('input');
        homeScore.type = 'number';
        homeScore.min = '0';
        homeScore.step = 'any';
        homeScore.inputMode = 'numeric';
        homeScore.className = 'simulator-score';
        homeScore.setAttribute('aria-label', `Score prévu pour ${homeTeam.name}`);
        const awayScore = homeScore.cloneNode();
        awayScore.setAttribute('aria-label', `Score prévu pour ${awayTeam.name}`);
        [homeScore, awayScore].forEach(input => {
            input.addEventListener('keydown', event => {
                if (event.key === '-' || event.key === 'Subtract') event.preventDefault();
            });
            input.addEventListener('input', () => {
                if (input.value !== '' && Number(input.value) < 0) input.value = '0';
            });
        });
        const saved = savedScores.get(`${homeNum}-${awayNum}`);
        if (saved) {
            homeScore.value = String(saved.home);
            awayScore.value = String(saved.away);
        }
        const separator = document.createElement('span');
        separator.className = 'simulator-score-separator';
        separator.textContent = '–';
        const awayName = document.createElement('span');
        awayName.className = 'simulator-team simulator-team-away';
        awayName.textContent = awayTeam.name;
        row.append(homeName, homeScore, separator, awayScore, awayName);
        row.dataset.matchKey = `${homeNum}-${awayNum}`;
        form.appendChild(row);
    });

    const actions = document.createElement('div');
    actions.className = 'simulator-actions';
    const simulateButton = document.createElement('button');
    simulateButton.type = 'submit';
    simulateButton.className = 'simulator-button';
    simulateButton.textContent = 'Simuler le classement';
    const resetButton = document.createElement('button');
    resetButton.type = 'button';
    resetButton.className = 'simulator-button simulator-button-secondary';
    resetButton.textContent = 'Effacer les scores';
    actions.append(simulateButton, resetButton);
    form.appendChild(actions);

    const feedback = document.createElement('p');
    feedback.className = 'simulator-feedback';
    feedback.setAttribute('role', 'alert');
    const result = document.createElement('div');
    form.addEventListener('submit', event => {
        event.preventDefault();
        const scores = new Map();
        for (const matchRow of form.querySelectorAll('.simulator-match')) {
            const inputs = matchRow.querySelectorAll('.simulator-score');
            const home = Number(inputs[0].value);
            const away = Number(inputs[1].value);
            if (inputs[0].value === '' || inputs[1].value === ''
                || !Number.isInteger(home) || !Number.isInteger(away)
                || home < 0 || away < 0 || home > 99 || away > 99) {
                feedback.textContent = 'Saisissez un score entier compris entre 0 et 99 pour chaque équipe.';
                result.replaceChildren();
                return;
            }
            scores.set(matchRow.dataset.matchKey, { home, away });
        }

        simulatorScores.set(stateKey, scores);
        feedback.textContent = '';
        renderSimulatedStandings(result, divisionData.teams, dayMatches, scores);
    });
    resetButton.addEventListener('click', () => {
        simulatorScores.delete(stateKey);
        renderNextMatchSimulator(divisionNumber);
    });

    section.append(form, feedback, result);
    container.replaceChildren(section);
    if (dayMatches.every(([homeNum, awayNum]) => savedScores.has(`${homeNum}-${awayNum}`))) {
        renderSimulatedStandings(result, divisionData.teams, dayMatches, savedScores);
    }
}

function createDivisionPairs() {
    const numDivisions = nbDivisionsForSeason;
    divisions = [];
    for (let i = 1; i <= numDivisions; i++) divisions.push(i);

    const tabSelect = document.querySelector('.division-tab-select');
    const tabContent = document.querySelector('.divisions-content');
    if (!tabSelect || !tabContent) return;
    tabSelect.innerHTML = '';
    tabContent.innerHTML = '';

    const tabSelectBonus = document.querySelector('.division-tab-select-bonus');
    const bonusContent = document.querySelector('.bonus-content');
    if (!tabSelectBonus || !bonusContent) return;
    tabSelectBonus.innerHTML = '';
    bonusContent.innerHTML = '';

    const tabSelectResults = document.querySelector('.division-tab-select-results');
    const resultsContent = document.querySelector('.results-content');
    if (!tabSelectResults || !resultsContent) return;
    tabSelectResults.innerHTML = '';
    resultsContent.innerHTML = '';

    const tabSelectMercato = document.querySelector('.division-tab-select-mercato');
    const mercatoContent = document.querySelector('.mercato-content');
    if (!tabSelectMercato || !mercatoContent) return;
    tabSelectMercato.innerHTML = '';
    mercatoContent.innerHTML = '';

    const tabSelectStats = document.querySelector('.division-tab-select-stats');
    const statsContent = document.querySelector('.stats-content');
    if (!tabSelectStats || !statsContent) return;
    tabSelectStats.innerHTML = '';
    statsContent.innerHTML = '';
   
    const tabSelectLigue = document.querySelector('.division-tab-select-ligue');
    const ligueContent = document.querySelector('.ligue-content');
    if (!tabSelectLigue || !ligueContent) return;
    tabSelectLigue.innerHTML = '';
    ligueContent.innerHTML = '';

    // Créer une liste déroulante pour sélectionner la paire de divisions à afficher
    const select = document.createElement('select');
    select.id = 'divisionPairSelect';
    select.setAttribute('aria-label', 'Sélection des paires de divisions');
    select.className = 'division-pair-select';
    tabSelect.appendChild(select);

    const selectBonus = select.cloneNode(true);
    tabSelectBonus.appendChild(selectBonus);

    const selectResults = select.cloneNode(true);
    tabSelectResults.appendChild(selectResults);

    const selectMercato = select.cloneNode(true);
    tabSelectMercato.appendChild(selectMercato);

    const selectStats = select.cloneNode(true);
    tabSelectStats.appendChild(selectStats);

    const selectLigue = select.cloneNode(true);
    tabSelectLigue.appendChild(selectLigue);

    const pairs = [];
    for (let i = 0; i < divisions.length; i += 2) {
        const pairNum = Math.floor(i / 2) + 1;
        const div1 = divisions[i];
        const div2 = divisions[i + 1];

        const option = document.createElement('option');
        option.value = String(pairNum);
        option.textContent = div2 ? `Divisions ${div1}-${div2}` : `Division ${div1}`;
        option.dataset.div1 = String(div1);
        if (div2) option.dataset.div2 = String(div2);

        option.className = 'division-pair-select';
        select.appendChild(option);

        const optionBonus = option.cloneNode(true);
        selectBonus.appendChild(optionBonus);

        const optionResults = option.cloneNode(true);
        selectResults.appendChild(optionResults);

        const optionMercato = option.cloneNode(true);
        selectMercato.appendChild(optionMercato);

        const optionStats = option.cloneNode(true);
        selectStats.appendChild(optionStats);

        const optionLigue = option.cloneNode(true);
        selectLigue.appendChild(optionLigue);

        const panelId = `panel-${pairNum}`;
        const pairContent = document.createElement('div');
        pairContent.className = 'division-pair';
        pairContent.id = panelId;
        pairContent.setAttribute('role', 'region');
        pairContent.setAttribute('aria-labelledby', `divisionPairLabel-${pairNum}`);
        pairContent.hidden = (i !== 0);

        // Construire le HTML pour les en-têtes de colonnes, en adaptant dynamiquement selon la taille de l'écran
        let theadHTML = `
            <th></th>
            <th>Equipe</th>
            <th style="text-align: center">Points</th>
        `;
        if (!isMobileWindow) {
            theadHTML += `
                <th style="text-align: center">J</th>
            `;
        }
        theadHTML += `
            <th style="text-align: center; text-wrap: nowrap">V/N/D</th>
        `;

        if (!isMobileWindow) {
            theadHTML += `
                <th style="text-align: center">Diff.</th>
                <th style="text-align: center">Buts<br>réels</th>
                <th style="text-align: center">Buts<br>MPG</th>
            `;
        }
        theadHTML += `<th style="text-align: center">Derniers<br>matchs</th>`;

        // Construire le HTML pour la paire (uniquement les classements)
        let html = `
            <div class="divisions">
                <div id="div${div1}" class="division">
                    <h2 id="divisionTitle${div1}"></h2>
                    <div class="table-scroll">
                        <table id="division${div1}" class="classement-table standings-table">
                            <thead>${theadHTML}</thead>
                            <tbody id="classementBodyDiv${div1}"></tbody>
                        </table>
                    </div>
                </div>
        `;

        if (div2) {
            html += `
                <div id="div${div2}" class="division">
                    <h2 id="divisionTitle${div2}"></h2>
                    <div class="table-scroll">
                        <table id="division${div2}" class="classement-table standings-table">
                            <thead>${theadHTML}</thead>
                            <tbody id="classementBodyDiv${div2}"></tbody>
                        </table>
                    </div>
                </div>
            `;
        }

        html += '</div>';
        pairContent.innerHTML = html;
        tabContent.appendChild(pairContent);

        const panelBonusId = `panelBonus-${pairNum}`;
        const pairBonusContent = document.createElement('div');
        pairBonusContent.className = 'division-pair';
        pairBonusContent.id = panelBonusId;
        pairBonusContent.setAttribute('role', 'region');
        pairBonusContent.setAttribute('aria-labelledby', `divisionPairLabel-${pairNum}`);
        pairBonusContent.hidden = (i !== 0);

        let htmlBonus = `
            <div class="divisions">
                <div id="bnDiv${div1}" class="division">
                    <h2 id="bonusDivisionTitle${div1}"></h2>
                    <div class="table-scroll">
                        <table id="bonusDivision${div1}" class="classement-table bonus-table">
                            <thead>
                                <tr>
                                    <th>Equipe</th>
                                    <th>Disponibles</th>
                                    <th>Joués</th>
                                    <th>Encaissés</th>
                                </tr>
                            </thead>
                            <tbody id="bonusBodyDiv${div1}"></tbody>
                        </table>
                    </div>
                </div>
        `;
        if (div2) {
            htmlBonus += `
                <div id="bnDiv${div2}" class="division">
                    <h2 id="bonusDivisionTitle${div2}"></h2>
                    <div class="table-scroll">
                        <table id="bonusDivision${div2}" class="classement-table bonus-table">
                            <thead>
                                <tr>
                                    <th>Equipe</th>
                                    <th>Disponibles</th>
                                    <th>Joués</th>
                                    <th>Encaissés</th>
                                </tr>
                            </thead>
                            <tbody id="bonusBodyDiv${div2}"></tbody>
                        </table>
                    </div>
                </div>
            `;
        }

        htmlBonus += '</div>';
        pairBonusContent.innerHTML = htmlBonus;
        bonusContent.appendChild(pairBonusContent);

        const panelResultsId = `panelResults-${pairNum}`;
        const pairResultsContent = document.createElement('div');
        pairResultsContent.className = 'division-pair';
        pairResultsContent.id = panelResultsId;
        pairResultsContent.setAttribute('role', 'region');
        pairResultsContent.setAttribute('aria-labelledby', `divisionPairLabel-${pairNum}`);
        pairResultsContent.hidden = (i !== 0);

        let htmlResults = `
            <div class="divisions">
                <div id="resultsDiv${div1}" class="division">
                    <h2 id="resultsTitle${div1}"></h2>
                    <div id="resultsBodyDiv${div1}"></div>
                </div>
        `;
        if (div2) {
            htmlResults += `
                <div id="resultsDiv${div2}" class="division">
                    <h2 id="resultsTitle${div2}"></h2>
                    <div id="resultsBodyDiv${div2}"></div>
                </div>
            `;
        }

        htmlResults += '</div>';
        pairResultsContent.innerHTML = htmlResults;
        resultsContent.appendChild(pairResultsContent);

        const panelMercatoId = `panelMercato-${pairNum}`;
        const pairMercatoContent = document.createElement('div');
        pairMercatoContent.className = 'division-pair';
        pairMercatoContent.id = panelMercatoId;
        pairMercatoContent.setAttribute('role', 'region');
        pairMercatoContent.setAttribute('aria-labelledby', `divisionPairLabel-${pairNum}`);
        pairMercatoContent.hidden = (i !== 0);
        
        let htmlMercato = `
            <div class="divisions">
                <div id="mercatoDiv${div1}" class="division">
                    <h2 id="mercatoTitle${div1}"></h2>
                    <div id="mercatoBodyDiv${div1}">
                    </div>
                </div>
        `;
        if (div2) {
            htmlMercato += `
                <div id="mercatoDiv${div2}" class="division">
                    <h2 id="mercatoTitle${div2}"></h2>
                    <div id="mercatoBodyDiv${div2}">
                    </div>
                </div>
            `;
        }

        htmlMercato += '</div>';
        pairMercatoContent.innerHTML = htmlMercato;
        mercatoContent.appendChild(pairMercatoContent);

        const panelStatsId = `panelStats-${pairNum}`;
        const pairStatsContent = document.createElement('div');
        pairStatsContent.className = 'division-pair';
        pairStatsContent.id = panelStatsId;
        pairStatsContent.setAttribute('role', 'region');
        pairStatsContent.setAttribute('aria-labelledby', `divisionPairLabel-${pairNum}`);
        pairStatsContent.hidden = (i !== 0);
        
        let htmlStats = `
            <div class="divisions">
                <div id="statsDiv${div1}" class="division">
                    <div id="evolutionContent${div1}">
                    </div>
                </div>
        `;
        if (div2) {
            htmlStats += `
                <div id="statsDiv${div2}" class="division">
                    <div id="evolutionContent${div2}">
                    </div>
                </div>
            `;
        }

        htmlStats += '</div>';
        pairStatsContent.innerHTML = htmlStats;
        statsContent.appendChild(pairStatsContent);

        const panelLigueId = `panelLigue-${pairNum}`;
        const pairLigueContent = document.createElement('div');
        pairLigueContent.className = 'division-pair';
        pairLigueContent.id = panelLigueId;
        pairLigueContent.setAttribute('role', 'region');
        pairLigueContent.setAttribute('aria-labelledby', `divisionPairLabel-${pairNum}`);
        pairLigueContent.hidden = (i !== 0);

        let htmlLigue = `
            <div class="divisions">
                <div id="ligueDiv${div1}" class="division">
                    <h2 id="ligueTitle${div1}"></h2>
                    <div id="ligueBodyDiv${div1}"></div>
                </div>
        `;
        if (div2) {
            htmlLigue += `
                <div id="ligueDiv${div2}" class="division">
                    <h2 id="ligueTitle${div2}"></h2>
                    <div id="ligueBodyDiv${div2}"></div>
                </div>
            `;
        }
        htmlLigue += '</div>';
        pairLigueContent.innerHTML = htmlLigue;
        ligueContent.appendChild(pairLigueContent);
        
        pairs.push({ pairNum, option, panel: pairContent, bonusPanel: pairBonusContent, resultsPanel: pairResultsContent, mercatoPanel: pairMercatoContent, statsPanel: pairStatsContent, liguePanel: pairLigueContent });
    }

    // Helper pour charger une paire par son numéro
    async function loadPairByNum(pairNum) {
        const item = pairs.find(p => p.pairNum === pairNum);
        if (!item) return;
        const opt = item.option;
        if (opt.dataset.loaded === 'true') return;
        if (opt.dataset.loading === 'true') {
            await new Promise(resolve => {
                opt.addEventListener('divisionpairloaded', resolve, { once: true });
            });
            return;
        }
        const div1 = parseInt(opt.dataset.div1, 10);
        const div2 = opt.dataset.div2 ? parseInt(opt.dataset.div2, 10) : null;
        opt.dataset.loading = 'true';
        const promises = [];
        try {
            promises.push(loadDivisionData(div1, getApiUrls(div1)));
            if (div2) promises.push(loadDivisionData(div2, getApiUrls(div2)));
        } catch (err) {
            console.error('Erreur lors de la préparation des URLs pour la paire', err);
            opt.dataset.loading = 'false';
            return;
        }
        try {
            await Promise.all(promises);
            opt.dataset.loaded = 'true';
            renderDashboard();
        } catch (err) {
            console.error('Erreur de chargement de la paire de divisions :', err);
        } finally {
            delete opt.dataset.loading;
            opt.dispatchEvent(new Event('divisionpairloaded'));
        }
    }

    function activatePanel(pairNum) {
        pairs.forEach(({pairNum: pn, panel, option, bonusPanel, resultsPanel, mercatoPanel, statsPanel, liguePanel}) => {
            const selected = pn === pairNum;
            panel.classList.toggle('active', selected);
            panel.hidden = !selected;
            option.selected = selected;
            bonusPanel.classList.toggle('active', selected);
            bonusPanel.hidden = !selected;
            resultsPanel.classList.toggle('active', selected);
            resultsPanel.hidden = !selected;
            mercatoPanel.classList.toggle('active', selected);
            mercatoPanel.hidden = !selected;
            statsPanel.classList.toggle('active', selected);
            statsPanel.hidden = !selected;
            liguePanel.classList.toggle('active', selected);
            liguePanel.hidden = !selected;
        });
    }

    const simulatorDivisionSelect = document.getElementById('simulatorDivisionSelect');
    const simulatorTabButton = document.querySelector('.tab-button[data-tab="simulator"]');
    if (simulatorDivisionSelect) {
        simulatorDivisionSelect.replaceChildren();
        divisions.forEach(divisionNumber => {
            const option = document.createElement('option');
            option.value = String(divisionNumber);
            option.textContent = `Division ${divisionNumber}`;
            simulatorDivisionSelect.appendChild(option);
        });

        const loadSimulatorDivision = async () => {
            const divisionNumber = Number(simulatorDivisionSelect.value);
            if (!Number.isInteger(divisionNumber) || divisionNumber < 1) return;
            const pairNum = Math.ceil(divisionNumber / 2);
            [select, selectBonus, selectResults, selectMercato, selectStats, selectLigue]
                .forEach(pairSelect => { pairSelect.value = String(pairNum); });
            pairNumSelected = pairNum;
            document.getElementById('simulatorContent').textContent = 'Chargement des matchs…';
            await loadPairByNum(pairNum);
            activatePanel(pairNum);
            renderNextMatchSimulator(divisionNumber);
        };

        simulatorDivisionSelect.value = String(divisions[0] || '');
        simulatorDivisionSelect.onchange = loadSimulatorDivision;
        if (simulatorTabButton) {
            simulatorTabButton.onclick = loadSimulatorDivision;
        }
    }

    // Écouter le changement de sélection
    select.addEventListener('change', () => {
        selectBonus.selectedIndex = select.selectedIndex;
        selectResults.selectedIndex = select.selectedIndex;
        selectMercato.selectedIndex = select.selectedIndex;
        selectStats.selectedIndex = select.selectedIndex;
        selectLigue.selectedIndex = select.selectedIndex;

        document.querySelectorAll('.division-pair').forEach(btn => btn.classList.remove('active'));
        showLoadingClassement();

        const pairNum = parseInt(select.value, 10);
        pairNumSelected = pairNum;
        loadPairByNum(pairNum).then(() => {
            activatePanel(pairNum);
            hideLoadingClassement();
        });
    });

    selectBonus.addEventListener('change', () => {
        select.selectedIndex = selectBonus.selectedIndex;
        selectResults.selectedIndex = selectBonus.selectedIndex;
        selectMercato.selectedIndex = selectBonus.selectedIndex;
        selectStats.selectedIndex = selectBonus.selectedIndex;
        selectLigue.selectedIndex = selectBonus.selectedIndex;

        document.querySelectorAll('.division-pair').forEach(btn => btn.classList.remove('active'));
        showLoadingClassement();

        const pairNum = parseInt(selectBonus.value, 10);
        pairNumSelected = pairNum;
        loadPairByNum(pairNum).then(() => {
            activatePanel(pairNum);
            hideLoadingClassement();
        });
    });

    selectResults.addEventListener('change', () => {
        select.selectedIndex = selectResults.selectedIndex;
        selectBonus.selectedIndex = selectResults.selectedIndex;
        selectMercato.selectedIndex = selectResults.selectedIndex;
        selectStats.selectedIndex = selectResults.selectedIndex;
        selectLigue.selectedIndex = selectResults.selectedIndex;

        const pairNum = parseInt(selectResults.value, 10);
        pairNumSelected = pairNum;
        document.querySelectorAll('.division-pair').forEach(btn => btn.classList.remove('active'));
        showLoadingClassement();
        loadPairByNum(pairNum).then(() => {
            activatePanel(pairNum);
            hideLoadingClassement();
        });
    });

    selectMercato.addEventListener('change', () => {
        select.selectedIndex = selectMercato.selectedIndex;
        selectBonus.selectedIndex = selectMercato.selectedIndex;
        selectResults.selectedIndex = selectMercato.selectedIndex;
        selectStats.selectedIndex = selectMercato.selectedIndex;
        selectLigue.selectedIndex = selectMercato.selectedIndex;

        const pairNum = parseInt(selectMercato.value, 10);
        pairNumSelected = pairNum;
        document.querySelectorAll('.division-pair').forEach(btn => btn.classList.remove('active'));
        showLoadingClassement();
        loadPairByNum(pairNum).then(() => {
            activatePanel(pairNum);
            hideLoadingClassement();
        });
    });

    selectStats.addEventListener('change', () => {
        select.selectedIndex = selectStats.selectedIndex;
        selectBonus.selectedIndex = selectStats.selectedIndex;
        selectResults.selectedIndex = selectStats.selectedIndex;
        selectMercato.selectedIndex = selectStats.selectedIndex;
        selectLigue.selectedIndex = selectStats.selectedIndex;

        const pairNum = parseInt(selectStats.value, 10);
        pairNumSelected = pairNum;
        document.querySelectorAll('.division-pair').forEach(btn => btn.classList.remove('active'));
        const root = document.getElementsByName('evolutionContent');
        if (root.length > 0) {
            root.forEach(el => el.innerHTML = '');
        }

        showLoadingByType('Evolution');
        loadPairByNum(pairNum).then(() => {
            activatePanel(pairNum);
            hideLoadingByType('Evolution');
            renderEvolutionTab();
        });

    });

    selectLigue.addEventListener('change', () => {
        select.selectedIndex = selectLigue.selectedIndex;
        selectBonus.selectedIndex = selectLigue.selectedIndex;
        selectResults.selectedIndex = selectLigue.selectedIndex;
        selectMercato.selectedIndex = selectLigue.selectedIndex;
        selectStats.selectedIndex = selectLigue.selectedIndex;

        const pairNum = parseInt(selectLigue.value, 10);
        pairNumSelected = pairNum;
        document.querySelectorAll('.division-pair').forEach(btn => btn.classList.remove('active'));
        showLoadingByType('Ligue');
        loadPairByNum(pairNum).then(() => {
            activatePanel(pairNum);
            hideLoadingByType('Ligue');
        });
    });

    // Charger immédiatement la première paire pour affichage à l'ouverture de la page
    if (pairs.length > 0) {
        select.selectedIndex = 0;
        selectBonus.selectedIndex = 0;
        selectResults.selectedIndex = 0;
        selectMercato.selectedIndex = 0;
        selectStats.selectedIndex = 0;
        selectLigue.selectedIndex = 0;
        loadPairByNum(pairs[0].pairNum).then(() => {
            activatePanel(pairs[0].pairNum);
            hideLoading();
            hideLoadingClassement();
            hideLoadingByType('Ligue');
            contentDisplay();
        });
    }
}

function getApiUrls(divisionNumber) {
    const codeLeagueAndSeasonNum = codeLeague + '_' + seasonNum;
    return {
        teams: `https://api.mlnstats.com/mpgleague/teams/${codeLeagueAndSeasonNum}_${divisionNumber}`,
        matches: `https://api.mpgstats.fr/mpgleague/matches/${codeLeagueAndSeasonNum}_${divisionNumber}`,
        mercato: `https://api.mpgstats.fr/mpgleague/mercato/${codeLeagueAndSeasonNum}_${divisionNumber}`
    };
}

function initializeData() {
    createDivisionPairs();
    // Initialiser structures internes sans déclencher d'appels API (lazy load on tab activation)
    bonusesRules = [];

    divisions.forEach(divisionNumber => {
        const idx = divisionNumber - 1;
        teamsOfDivision[idx] = [];
        liveStandings[idx] = [];
        calendarDiv[idx] = [];
        matches[idx] = [];
    });
}

function buildCalendarResults(matchesData, divIndex) {

    let poolPlayersMPG = [];
    let poolPlayersMpgStatsLigueByK = new Map();
    
    switch (cleanName) {
        case 'Ligue-1':
            poolPlayersMPG = poolPlayersMPGLigue1;
            poolPlayersMpgStatsLigueByK = poolPlayersMpgStatsLigue1ByK;
            break;
        case 'Ligue-2':
            poolPlayersMPG = poolPlayersMPGLigue2;
            poolPlayersMpgStatsLigueByK = poolPlayersMpgStatsLigue2ByK;
            break;
        default:
            console.warn('Ligue non reconnue pour l\'association des données de calendrier et de résultats : ', cleanName);
            break;
    }

    calendarDiv[divIndex].forEach((cal, idxDay) => {

        cal.matches.forEach((calDay) => {
            calDay.homePlayer = teamsOfDivision[divIndex]?.filter(it => it.teamNum === calDay[0]).slice().shift();
            calDay.awayPlayer = teamsOfDivision[divIndex]?.filter(it => it.teamNum === calDay[1]).slice().shift();

            const timelineDayHome = matchesData?.division?.teams?.filter(it => it.teamNum === calDay[0]).slice().shift().timeline[idxDay];
            const timelineDayAway = matchesData?.division?.teams?.filter(it => it.teamNum === calDay[1]).slice().shift().timeline[idxDay];

            // Calcul des buts encaissés pour définir le score adverse
            calDay.scoreAway = cal.isPlayed || cal.isPlayoffs ? timelineDayHome ? (timelineDayHome.g || 0) + (timelineDayHome.m || 0) : undefined : undefined;

            // Badges gagnés lors du match par le joueur à domicile
            calDay.homeBadges = timelineDayHome?.d || [];

            const homeScorers = new Map();
            // Buteurs MPG du joueur à domicile pour ce match
            timelineDayHome?.M?.forEach(plMpgId => {
                const plMpg = poolPlayersMPG.filter(p => p.id === ('mpg_championship_player_' + plMpgId));
                if (plMpg.length > 0) {
                    plMpg.map(pl => homeScorers.set(pl.lastName, { mpg: true, csc: false, goals: 1 }));
                } else {
                    // si rien ne correspond dans poolPlayersMPG, on considère le buteur comme inconnu
                    homeScorers.set('Inconnu (' + plMpgId + ')', { mpg: true, csc: false, goals: 1 });                    
                }
            });

            // Concétener les balises l et s de la timeline pour identifier tous les joueurs titulaires et remplaçants de l'équipe à domicile
            const idHomePlayers = [timelineDayHome?.l, timelineDayHome?.s].flat();

            // Buteurs réels du joueur à domicile pour ce match
            timelineDayHome?.G?.forEach(goals => {
                Object.entries(goals).forEach(([key, compteur]) => {
                    if (key === 'NaN') { // Cas des rotaldos
                        homeScorers.set('Rotaldo', { mpg: false, csc: true, goals: compteur });
                    } else {
                        const mpgStatsPlayer = poolPlayersMpgStatsLigueByK[Number(key)];
                        if (mpgStatsPlayer === undefined) {
                            homeScorers.set('Inconnu (' + key + ')', { mpg: false, csc: false, goals: compteur });
                        } else {
                            const csc = !idHomePlayers.includes(mpgStatsPlayer?.i);
                            const plMpgK = poolPlayersMPG.filter(p => p.id === ('mpg_championship_player_' + key));
                            if (plMpgK) {
                                plMpgK.map(p => homeScorers.set((csc ? '(csc) ' : '') + p.lastName, { mpg: false, csc: csc, goals: compteur }));
                            } else {
                                homeScorers.set((csc ? '(csc) ' : '') + mpgStatsPlayer.name, { mpg: false, csc: csc, goals: compteur });
                            }
                        }
                    }
                });
            });
            calDay.homeScorers = homeScorers;
            
            // Calcul des buts encaissés pour définir le score adverse
            calDay.scoreHome = cal.isPlayed || cal.isPlayoffs ? timelineDayAway ? (timelineDayAway.g || 0) + (timelineDayAway.m || 0) : undefined : undefined;

            // Badges gagnés lors du match par le joueur visiteur
            calDay.awayBadges = timelineDayAway?.d || [];

            const awayScorers = new Map();
            // Buteurs MPG du joueur visiteur pour ce match
            timelineDayAway?.M?.forEach(plMpgId => {
                const plMpg = poolPlayersMPG.filter(p => p.id === ('mpg_championship_player_' + plMpgId))
                if (plMpg.length > 0) {
                    plMpg.map(p => awayScorers.set(p.lastName, { mpg: true, csc: false, goals: 1 }));
                } else {
                    // si rien ne correspond dans poolPlayersMPG, on considère le buteur comme inconnu
                    awayScorers.set('Inconnu (' + plMpgId + ')', { mpg: true, csc: false, goals: 1 });                    
                }
            });

            // Concétener les balises l et s de la timeline pour identifier tous les joueurs titulaires et remplaçants de l'équipe extérieure
            const iAwayPlayers = [timelineDayAway?.l, timelineDayAway?.s].flat();
            
            // Buteurs réels du joueur visiteur pour ce match
            timelineDayAway?.G?.forEach(goals => {
                Object.entries(goals).forEach(([key, compteur]) => {
                    if (key === 'NaN') { // Cas des rotaldos
                        awayScorers.set('Rotaldo', { mpg: false, csc: true, goals: compteur });
                    } else {
                        const mpgStatsPlayer = poolPlayersMpgStatsLigueByK[Number(key)];
                        if (mpgStatsPlayer === undefined) {
                            awayScorers.set('Inconnu (' + key + ')', { mpg: false, csc: false, goals: compteur });
                        } else {
                            const csc = !iAwayPlayers.includes(mpgStatsPlayer?.i);
                            const plMpgK = poolPlayersMPG.filter(p => p.id === ('mpg_championship_player_' + key));
                            if (plMpgK) {
                                plMpgK.map(p => awayScorers.set(p.lastName + (csc ? ' (csc)' : ''), { mpg: false, csc: csc, goals: compteur }));
                            } else {
                                awayScorers.set(mpgStatsPlayer.name + (csc ? ' (csc)' : ''), { mpg: false, csc: csc, goals: compteur });
                            }
                        }
                    }
                });
            });
            calDay.awayScorers = awayScorers;
        })
    });
}

async function loadDivisionData(divisionNumber, urls) {
    try {
        const [teamsResponse, matchesResponse, mercatoResponse] = await Promise.all([
            fetch(urls.teams),
            fetch(urls.matches),
            fetch(urls.mercato)
        ]);

        const teamsData = await teamsResponse.json();
        const matchesData = await matchesResponse.json();
        const mercatoData = await mercatoResponse.json();

        // Normaliser l'indexation : nos tableaux internes sont 0-based, les divisions sont 1-based
        const divIndex = divisionNumber - 1;

        // Stocker les équipes (provenant de l'API teams)
        teamsOfDivision[divIndex] = teamsData?.teams || [];

        mercatos[divIndex] = mercatoData || [];
        matches[divIndex] = matchesData || [];

        // Nettoyer les anciens containers DOM
        const classementBody = document.getElementById(`classementBodyDiv${divisionNumber}`);
        if (classementBody) classementBody.innerHTML = '';
        const divisionTitle = document.getElementById(`divisionTitle${divisionNumber}`);
        if (divisionTitle) divisionTitle.innerHTML = '';

        const bonusBody = document.getElementById(`bonusBodyDiv${divisionNumber}`);
        if (bonusBody) bonusBody.innerHTML = '';
        const bonusDivisionTitle = document.getElementById(`bonusDivisionTitle${divisionNumber}`);
        if (bonusDivisionTitle) bonusDivisionTitle.innerHTML = '';

        const resultsTitle = document.getElementById(`resultsTitle${divisionNumber}`);
        if (resultsTitle) resultsTitle.innerHTML = '';
        const resultsBody = document.getElementById(`resultsBodyDiv${divisionNumber}`);
        if (resultsBody) resultsBody.innerHTML = '';

        const mercatoTitle = document.getElementById(`mercatoTitle${divisionNumber}`);
        if (mercatoTitle) mercatoTitle.innerHTML = '';
        const mercatoBody = document.getElementById(`mercatoBodyDiv${divisionNumber}`);
        if (mercatoBody) mercatoBody.innerHTML = '';

        // Récupérer et stocker les données de classement et calendrier
        nbPlayers = matchesData?.division?.teams?.length || nbPlayers;
        liveStandings[divIndex] = matchesData?.liveStandings || [];
        calendarDiv[divIndex] = matchesData?.calendar || [];
        bonusesRules = matchesData?.division.bonusesRules || [];

        // Totaliser le nombre de bonus pour la division en sommant les compteurs de chaque type de bonus
        const nbBonusesDivision = Object.values(bonusesRules).reduce((total, value) => total + value, 0);

        // Pour les ligues avec bonus, adapter dynamiquement les règles de bonus et le nombre de bonus Uber en fonction du nombre de joueurs dans la division et de la date de création de la division pour gérer le remplacement du bonus Chapron par le bonus Cheat à partir d'août 2025
        if (nbBonusesDivision > 0) {
            // Adapter les règles de bonus en fonction de la date de création de la division pour gérer le remplacement du bonus Chapron par le bonus Cheat à partir d'août 2025
            const isBonusChapronReplaced = matchesData?.division?.MPGcreatedAt && new Date(matchesData.division.MPGcreatedAt) >= new Date('2025-08-01');
            if (isBonusChapronReplaced) {
                bonusesRules.chapron = undefined;
                if (nbPlayers > 7) {
                    bonusesRules.cheat = 1;
                    bonusesRules.tonton = 1;
                }
            } else {
                if (nbPlayers > 7) {
                    bonusesRules.chapron = 1;
                    bonusesRules.cheat = undefined;
                    bonusesRules.tonton = 1;
                }
            }

            // Adapter le nombre de bonus Uber en fonction du nombre de joueurs dans la division
            switch (nbPlayers) {
                case 4:
                    bonusesRules.uber = 1;
                    break;
                case 6:
                    bonusesRules.uber = 2;
                    break;
                default:
                    bonusesRules.uber = 3;
            }
        }
        // Stocker les détails de base des bonus pour la division
        baseBonusDetails = bonusDetails();

        // Associer les résultats des matchs au calendrier des matchs pour afficher dans l'onglet de résultats
        buildCalendarResults(matchesData, divIndex);

        // Construire les maps de bonus
        matchesData?.division?.teams?.forEach((mpgTeam) => {
            const listeBonus = bonusList();
            mpgTeam.timeline.filter(t => t !== null).forEach((day, index) => {
                const opponentTeam = matchesData?.division?.teams?.filter(team => team.id === day.o).slice().shift();
                const opponentPlayerName = farmersPlayers().get(opponentTeam.MPGuserId)?.name || opponentTeam.name;

                // Filtrer les bonus non pertinents (0 : Capitaine, 8 : 4 défenseurs, 9 : 5 défenseurs)
                const idxBonus = day?.b?.filter(bonus => ![0, 8, 9].includes(bonus)).flatMap(bonus => bonus);

                // Construire une map des bonus ciblés pour chaque opposant
                const keyOpponentId = day.o;

                if (idxBonus && idxBonus.length === 1) {
                    const existingData = mapBonusTargeted.get(keyOpponentId) || [];
                    const currentTeamName = farmersPlayers().get(mpgTeam.MPGuserId)?.name || mpgTeam.name;
                    mapBonusTargeted.set(keyOpponentId, [...existingData, {nom : currentTeamName, bonus: idxBonus, day: index + 1}]);

                    const existingDataPlayed = mapBonusPlayed.get(mpgTeam.id) || [];
                    const detail = listeBonus[idxBonus[0]];
                    mapBonusPlayed.set(mpgTeam.id, [...existingDataPlayed, {adversaire : opponentPlayerName, bonus: idxBonus[0], day: index + 1, info: detail, teamNum : mpgTeam.teamNum}]);
                } else {
                    mapBonusTargeted.set(keyOpponentId, mapBonusTargeted.get(keyOpponentId) || []);
                    mapBonusPlayed.set(mpgTeam.id, mapBonusPlayed.get(mpgTeam.id) || []);
                }
            });
        });

        // Créer le composant d'affichage pour la division
        expandableTables.push(new ExpandableTable(
            `classementBodyDiv${divisionNumber}`,
            `divisionTitle${divisionNumber}`,
            matchesData.division,
            `bonusBodyDiv${divisionNumber}`,
            `bonusDivisionTitle${divisionNumber}`,
            `resultsBodyDiv${divisionNumber}`,
            `resultsTitle${divisionNumber}`,
            `ligueBodyDiv${divisionNumber}`,
            `ligueTitle${divisionNumber}`,
            `mercatoBodyDiv${divisionNumber}`,
            `mercatoTitle${divisionNumber}`
        ));
    } catch (error) {
        console.error(`Error loading division ${divisionNumber} data:`, error);
    }
}

function renderDashboard() {
    const root = document.getElementById('dashboardContent');
    if (!root) return;
    root.replaceChildren();

    const loadedDivisions = divisions
        .map(divisionNumber => ({
            divisionNumber,
            data: matches[divisionNumber - 1]?.division
        }))
        .filter(item => Array.isArray(item.data?.teams) && item.data.teams.length > 0);

    const intro = document.createElement('section');
    intro.className = 'dashboard-hero';
    const title = document.createElement('h2');
    title.textContent = 'Tableau de bord';
    const subtitle = document.createElement('p');

    let dtlLibelle = `${dataLeague.name} / Saison ${seasonNum}`;
    if (nbDivisionsForSeason > 1)
        dtlLibelle += ` (${nbDivisionsForSeason} divisions)`;
    subtitle.textContent = dtlLibelle;

    intro.append(title, subtitle);

    const actions = document.createElement('div');
    actions.className = 'dashboard-actions';
    [
        ['Voir le classement', 'classement'],
        ['Voir les résultats', 'results'],
        ['Ouvrir le mercato', 'mercato']
    ].forEach(([label, tabName]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'dashboard-action';
        button.dataset.dashboardTab = tabName;
        button.textContent = label;
        actions.appendChild(button);
    });
    intro.appendChild(actions);
    root.appendChild(intro);

    const totalTeams = loadedDivisions.reduce((sum, item) => sum + item.data.teams.length, 0);
    const currentRound = loadedDivisions.reduce(
        (max, item) => Math.max(max, Number(item.data.leagueDayScan) || 0),
        0
    );
    const summary = document.createElement('div');
    summary.className = 'dashboard-summary-grid';
    [
        ['Divisions chargées', loadedDivisions.length],
        ['Managers suivis', totalTeams],
        ['Journée jouée', currentRound ? `J${currentRound}` : '—']
    ].forEach(([label, value]) => {
        const card = document.createElement('article');
        card.className = 'dashboard-summary-card';
        const valueElement = document.createElement('strong');
        valueElement.textContent = String(value);
        const labelElement = document.createElement('span');
        labelElement.textContent = label;
        card.append(valueElement, labelElement);
        summary.appendChild(card);
    });
    root.appendChild(summary);

    const divisionGrid = document.createElement('div');
    divisionGrid.className = 'dashboard-division-grid';
    loadedDivisions.forEach(({ divisionNumber, data }) => {
        const teams = data.teams.slice().sort((a, b) => (a.poolRank ?? Infinity) - (b.poolRank ?? Infinity));
        const card = document.createElement('section');
        card.className = 'dashboard-division-card';

        const heading = document.createElement('div');
        heading.className = 'dashboard-division-heading';
        const divisionTitle = document.createElement('h3');
        divisionTitle.textContent = data.name && data.name !== 'undefined' ? data.name : `Division ${divisionNumber}`;
        const roundBadge = document.createElement('span');
        roundBadge.className = 'dashboard-round-badge';
        roundBadge.textContent = data.leagueDayScan ? `J${data.leagueDayScan}` : `${teams.length} équipes`;
        heading.append(divisionTitle, roundBadge);
        card.appendChild(heading);

        const leadTitle = document.createElement('h4');
        leadTitle.textContent = 'Les mieux classés';
        card.appendChild(leadTitle);

        const leaderboard = document.createElement('ol');
        leaderboard.className = 'dashboard-leaderboard';
        teams.slice(0, 3).forEach((team, index) => {
            const row = document.createElement('li');
            const rank = document.createElement('span');
            rank.className = 'dashboard-rank';
            rank.textContent = String(index + 1);
            const details = document.createElement('div');
            details.className = 'dashboard-team-details';
            const profileButton = document.createElement('button');
            profileButton.type = 'button';
            profileButton.className = 'dashboard-team-link';
            profileButton.textContent = team.name;
            profileButton.addEventListener('click', () => {
                openTeamProfile(team, divisionNumber, index + 1, teams);
            });
            const manager = document.createElement('span');
            manager.textContent = getTeamManagerName(team, divisionNumber);
            details.append(profileButton, manager);
            const points = document.createElement('strong');
            points.textContent = `${team.points ?? 0} pts`;
            row.append(rank, details, points);
            leaderboard.appendChild(row);
        });
        card.appendChild(leaderboard);

        divisionGrid.appendChild(card);
    });

    if (loadedDivisions.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'dashboard-empty';
        empty.textContent = 'Les informations de classement apparaîtront ici dès que les données de la ligue seront chargées.';
        divisionGrid.appendChild(empty);
    }
    root.appendChild(divisionGrid);
}

document.getElementById('dashboardContent')?.addEventListener('click', event => {
    const action = event.target.closest('[data-dashboard-tab]');
    if (!action) return;
    const tabButton = Array.from(document.querySelectorAll('.tab-button'))
        .find(button => button.dataset.tab === action.dataset.dashboardTab);
    tabButton?.click();
});

const ringElement = '<span class="badge"><img src="./img/png/ring.png" style="vertical-align: bottom; width: 20px"/></span>';
const spoonElement = '<span class="badge"><img src="./img/png/spoon.png" style="vertical-align: bottom; width: 40px"/></span>';

/**
 * Charger et injecter des fragments SVG référencés par [data-src].
 * Utilise un cache pour éviter les fetchs répétés.
 */
const _svgCache = new Map();

// Récupère le texte SVG (lève en cas d'erreur)
async function fetchSvgText(src) {
    const res = await fetch(src, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`SVG load failed ${src} (${res.status})`);
    return await res.text();
}

// Précharge un SVG et le met en cache (utilisez ceci au démarrage si vous voulez warm-up)
async function prefetchSvg(src) {
    if (!src || _svgCache.has(src)) return;
    try {
        const res = await fetchSvgText(src);
        _svgCache.set(src, res);
    } catch (err) {
        console.warn('prefetchSvg failed', src, err);
    }
}

async function loadSvgComponents(root = document) {
    const placeholders = Array.from(root.querySelectorAll('.svg-component[data-src]'));
    if (placeholders.length === 0) return;

    await Promise.all(placeholders.map(async el => {
        const src = el.getAttribute('data-src');
        if (!src) return;
        try {
            let svgText = _svgCache.get(src);
            if (!svgText) {
                const res = await fetch(src, {cache: 'no-cache'});
                if (!res.ok) throw new Error('Failed to load ' + src);
                svgText = await res.text();
                _svgCache.set(src, svgText);
            }
            // Insérer le SVG inline (accessible) et conserver les attributs aria si présents.
            el.innerHTML = svgText;
            // Si aria-hidden ou aria-labelledby existe sur le placeholder, propage-les au SVG inséré
            const svg = el.querySelector('svg');
            if (svg) {
                for (const attr of ['aria-hidden', 'aria-labelledby', 'role', 'title']) {
                    if (el.hasAttribute(attr) && !svg.hasAttribute(attr)) {
                        svg.setAttribute(attr, el.getAttribute(attr));
                    }
                }
            }
        } catch (err) {
            // en cas d'erreur, laisser le placeholder vide ou insérer un fallback simple
            console.error('loadSvgComponents:', err);
            el.innerHTML = '';
        }
    }));
}

// Gestion des onglets
document.querySelectorAll('.tab-button').forEach(button => {
    button.addEventListener('click', () => {
        const submenu = button.nextElementSibling;
        if (submenu?.classList.contains('submenu') && window.matchMedia('(max-width: 768px)').matches) {
            const menuItem = button.closest('.tab-item');
            const isOpen = menuItem.classList.toggle('menu-open');
            button.setAttribute('aria-expanded', String(isOpen));
        } else if (button.closest('.submenu')) {
            const menuItem = button.closest('.tab-item');
            menuItem.classList.remove('menu-open');
            menuItem.querySelector(':scope > .tab-button')?.setAttribute('aria-expanded', 'false');
        }

        // Masquer le message d'erreur lors du changement d'onglet au cas où il était visible
        document.getElementById('error').style.display = 'none';

        const tabId = button.getAttribute('data-tab');
        
        document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
        
        button.classList.add('active');
        document.getElementById(tabId + '-tab').classList.add('active');
    });
});

const otherLeaguesSelect = document.getElementById('otherLeaguesSelect');
otherLeaguesSelect.innerHTML = '';
otherLeaguesSelect.className = 'division-pair-select';

let leagues = new Map();
leagues.set("PNAL4RJN", "Farmers-Visas League");

leagues.set("T4D5JPZU", "Referential League");
leagues.set("T3UZYS9D", "Staging League");
leagues.set("TTD7J493", "Champions Referential League");
leagues.set("U5HVTWCR", "Gold Referential League");
leagues.set("UTRUYWZT", "L1+ CP");

// trier la map leagues par ordre alphabétique de la valeur
leagues = new Map([...leagues.entries()].sort((a, b) => a[1].localeCompare(b[1])));

// Ajouter une option vide pour permettre de revenir à la sélection manuelle
const emptyOption = document.createElement('option');
emptyOption.value = '';
emptyOption.textContent = '';
emptyOption.className = 'division-pair-select';
otherLeaguesSelect.appendChild(emptyOption);

// parcourir la map leagues pour ajouter dans une liste les clés et valeurs
leagues.forEach((value, key) => {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = `${value} (${key})`;
    option.className = 'division-pair-select';
    otherLeaguesSelect.appendChild(option);
});


// Variable pour suivre la ligne actuellement étendue
let currentExpandedRowId = null;

let mapBonusTargeted = new Map();
let mapBonusPlayed = new Map();
let expandableTables = [];
let matches = [];
const simulatorScores = new Map();

// Classe pour gérer le tableau extensible
class ExpandableTable {
    constructor(containerId, divisionTitleId, data, bonusContainerId, bonusDivisionTitleId, resultsContainerId, resultsTitleId, ligueContainerId, ligueTitleId, mercatoContainerId, mercatoTitleId) {
        this.container = document.getElementById(containerId);
        this.bonusContainer = document.getElementById(bonusContainerId);
        this.divisionTitleId = divisionTitleId;
        this.bonusDivisionTitleId = bonusDivisionTitleId;
        this.data = data;
        this.divNum = data.divisionNum;
        this.clickHandler = null; // Référence à l'écouteur de clic
        this.resultsContainer = document.getElementById(resultsContainerId);
        this.resultsTitleId = resultsTitleId;
        this.mercatoContainer = document.getElementById(mercatoContainerId);
        this.mercatoTitleId = mercatoTitleId;
        this.ligueContainer = document.getElementById(ligueContainerId);
        this.ligueTitleId = ligueTitleId;
        this.init();
    }

    init() {
        this.render();
        this.attachEventListeners();
    }

    // Méthode pour nettoyer le composant
    destroy() {
        // Fermer la ligne étendue si elle existe
        if (currentExpandedRowId) {
            this.closeExpandedRow(currentExpandedRowId);
        }
        
        // Supprimer les écouteurs d'événements
        if (this.clickHandler) {
            this.container.removeEventListener('click', this.clickHandler);
            this.clickHandler = null;
        }
        
        // Vider le contenu
        if (this.container) {
            this.container.innerHTML = '';
        }
        if (this.bonusContainer) {
            this.bonusContainer.innerHTML = '';
        }
        if (this.resultsContainer) {
            this.resultsContainer.innerHTML = '';
        }
        if (this.mercatoContainer) {
            this.mercatoContainer.innerHTML = '';
        }
        if (this.ligueContainer) {
            this.ligueContainer.innerHTML = '';
        }

        const divisionTitle = document.getElementById(this.divisionTitleId);
        if (divisionTitle) {
            divisionTitle.innerHTML = '';
        }

        const bonusDivisionTitle = document.getElementById(this.bonusDivisionTitleId);
        if (bonusDivisionTitle) {
            bonusDivisionTitle.innerHTML = '';
        }

        const resultsTitle = document.getElementById(this.resultsTitleId);
        if (resultsTitle) {
            resultsTitle.innerHTML = '';
        }

        const mercatoTitle = document.getElementById(this.mercatoTitleId);
        if (mercatoTitle) {
            mercatoTitle.innerHTML = '';
        }

        const ligueTitle = document.getElementById(this.ligueTitleId);
        if (ligueTitle) {
            ligueTitle.innerHTML = '';
        }

        // Libérer les références
        this.container = null;
        this.bonusContainer = null;
        this.divisionTitleId = null;
        this.bonusDivisionTitleId = null;
        this.data = null;
        this.resultsContainer = null;
        this.resultsTitleId = null;
        this.mercatoContainer = null;
        this.mercatoTitleId = null;
        this.ligueContainer = null;
        this.ligueTitleId = null;
    }

    render() {
        // Personnalisation du nom de la division
        let divisionName = this.data.name === "undefined" ? `Division ${this.divNum}` : this.data.name;

        const divisionTitle = document.getElementById(this.divisionTitleId);
        divisionTitle.innerHTML = '';
        const divisionSpan = document.createElement('span');
        divisionSpan.innerHTML = `<p>${divisionName}<h6>(mode : ${this.data.mode === 'default' ? 'défaut' : this.data.mode + ' de ' + this.data.playoffsTeams + ' équipes'})</h6></p>`;
        divisionTitle.appendChild(divisionSpan);

        const bonusDivisionTitle = document.getElementById(this.bonusDivisionTitleId);
        bonusDivisionTitle.innerHTML = '';
        const bonusDivisionSpan = document.createElement('span');
        bonusDivisionSpan.innerHTML = `<p>${divisionName}</p>`;
        bonusDivisionTitle.appendChild(bonusDivisionSpan);

        const resultsTitle = document.getElementById(this.resultsTitleId);
        resultsTitle.innerHTML = '';
        const resultsSpan = document.createElement('span');
        resultsSpan.innerHTML = `<p>${divisionName}</p>`;
        resultsTitle.appendChild(resultsSpan);

        const mercatoTitle = document.getElementById(this.mercatoTitleId);
        mercatoTitle.innerHTML = '';
        const mercatoSpan = document.createElement('span');
        mercatoSpan.innerHTML = `<p>${divisionName}</p>`;
        mercatoTitle.appendChild(mercatoSpan);

        const ligueTitle = document.getElementById(this.ligueTitleId);
        ligueTitle.innerHTML = '';
        const ligueSpan = document.createElement('span');
        ligueSpan.innerHTML = `<p>${divisionName}</p>`;
        ligueTitle.appendChild(ligueSpan);

        this.container.innerHTML = '';
        this.bonusContainer.innerHTML = '';
        this.resultsContainer.innerHTML = '';
        this.mercatoContainer.innerHTML = '';
        this.ligueContainer.innerHTML = '';

        this.resultsContainer.appendChild(this.createResults(this.divNum));

        this.ligueContainer.appendChild(this.createNextDayMatch(this.divNum));

        // Tri des équipes par ordre de classement dans la division avant les playoffs
        this.data.teams.sort((a, b) => {
            return a.poolRank - b.poolRank;
        });
        // Récupérer la dernière équipe de la division avant les playoffs pour lui attribuer la cuillère de bois
        const lastTeam = this.data.teams[this.data.teams.length - 1];
        this.data.teams.forEach((mpgTeam, index) => {
            this.container.appendChild(this.createDataRow(mpgTeam, index, lastTeam));
            this.bonusContainer.appendChild(this.createBonusRow(mpgTeam));
        });
        this.mercatoContainer.appendChild(this.createMercato());
    }
    
    createDataRow(mpgTeam, index, lastTeam) {
        const position = index + 1;
        let positionClass = '';

        const wdl = mpgTeam.win + '/' + mpgTeam.draw + '/' + mpgTeam.loss;
        const realGoals = formatGP(mpgTeam.realGP) + '/' + formatGC(mpgTeam.realGC)
        const mpgGoals = formatGP(mpgTeam.MPGGP) + '/' + formatGC(mpgTeam.MPGGC);
        const farmerPlayer = farmersPlayers().get(mpgTeam.MPGuserId);
        const playerName = farmerPlayer?.name ?? dataLeague.divisions.filter(div => div.seasonNum.toString() === seasonNum && div.divisionNum === this.divNum)
            .slice().shift().teams.filter(t => t.teamNum === mpgTeam.teamNum).slice().shift().user.name;
    
        // Construire une liste des bonus utilisés par le joueur
        const bonusFormates = formatBonusTitle(mpgTeam.bonusTab);

        // Gestion de l'anneau, extraction de la dernière journée de championnat sans modifier l'original
        let ring = '';
        const lastTimeline = [...mpgTeam.timeline].pop();
        if (lastTimeline?.P === 1) {
            ring = ringElement;
        }

        let spoon = '';
        if (mpgTeam.teamNum === lastTeam.teamNum) {
            spoon = spoonElement;
        }

        // Gestion de la variation de position
        const lsTeam = liveStandings[this.divNum-1]?.filter(item => item.teamNum === mpgTeam.teamNum).pop();
        let variation = lsTeam?.variation ?? 0;
        let variationImg = '';
        if (variation < 0) {
            variationImg = '<img src="https://assets.eurosport.io/web/inArenaIcons/table-down.svg" style="width: 15px;"/>'
        } else if (variation > 0) {
            variationImg = '<img src="https://assets.eurosport.io/web/inArenaIcons/table-up.svg" style="width: 15px;"/>';
        }
        
        // Gestion du classement
        if (position === 1) {
            positionClass = ' first';
        } else if (position === 2) {
            positionClass = ' second';
        } else if (position === 3) {
            positionClass = ' third';
        }

        const tr = document.createElement('tr');
        tr.className = 'data-row';
        tr.setAttribute('data-row-id', mpgTeam.id);

        if (this.data.mode === 'default') {
            // Mise en évidence des équipes en situation de promotion
            if (mpgTeam.nextPromotion === 1) {
                tr.style.backgroundColor = 'rgba(0, 255, 0, 0.1)';
            }
            // Mise en évidence des équipes en situation de relégation
            else if (mpgTeam.nextPromotion === -1 && nbDivisionsForSeason !== this.divNum) {
                tr.style.backgroundColor = 'rgba(255, 0, 0, 0.1)';
            }
        }

        // Résultats des dernières journées
        const lastFiveMatches = document.createElement('div');
        const lastFiveMatchesChild = document.createElement('div');
        lastFiveMatchesChild.style.display = 'inline-flex';
        lastFiveMatches.appendChild(lastFiveMatchesChild);

        mpgTeam.timeline.filter(t => t !== null)
            .slice(isMobileWindow ? -3 : -5)  // Garder uniquement les 3 ou 5 derniers éléments
            .forEach((day) => {
                // Sommer les buts réels marqués
                let butsGP = day.G?.flatMap(obj => Object.values(obj))
                    .reduce((a, b) => a + b, 0) || 0;
                // Ajouter les buts MPG
                butsGP += day.M?.length || 0;

                // Somme des buts encaissés
                const butsGC = (day.g || 0) + (day.m || 0);

                const currentTeamName = farmersPlayers().get(mpgTeam.MPGuserId)?.name || mpgTeam.name;

                // Identifier le joueur adverse à partir de son ID
                const opponentTeam = this.data.teams.filter(team => team.id === day.o).slice().shift();
                const opponentPlayerName = farmersPlayers().get(opponentTeam.MPGuserId)?.name || opponentTeam.name;

                // Construction du titre de l'icône
                let titleDay;
                if (day.S === 'H') {
                    // Match à domicile 'Home'
                    titleDay = `${currentTeamName} ${butsGP} - ${butsGC} ${opponentPlayerName}`;
                } else {
                    // Match à l'extérieur 'Away'
                    titleDay = `${opponentPlayerName} ${butsGC} - ${butsGP} ${currentTeamName}`;
                }

                switch (day.r) {
                    case 'W': lastFiveMatchesChild.appendChild(createSuccessIconElement(titleDay)); break;
                    case 'D': lastFiveMatchesChild.appendChild(createNulIconElement(titleDay)); break;
                    case 'L': lastFiveMatchesChild.appendChild(createDefeatIconElement(titleDay)); break;
                }
            });

        const nbMissingTimelines = (isMobileWindow ? 3 : 5) - mpgTeam.timeline.length;
        Array.from({ length: nbMissingTimelines }, () => {
            lastFiveMatchesChild.appendChild(createNotPlayedIconElement());
        });

        const leagueDay = this.data.leagueDayScan ?? '-';

        let rowHTML = `
            <td class="position${positionClass}"><span>${position}${variationImg}</span></td>
            <td class="joueur-name" title="${bonusFormates}">
                <span class="team-name-with-shirt">${farmerPlayer ? `<button class="club-shirt-button" type="button" aria-label="Agrandir le maillot de ${mpgTeam.name}"><img class="club-shirt" src="${farmerPlayer.image}" alt=""></button>` : ''}
                    <button class="team-profile-open" type="button" aria-label="Ouvrir la fiche de ${mpgTeam.name}">${mpgTeam.name}</button>
                </span>
                <br>${playerName !== '' && '<span class="joueur-name-real">' + playerName + '</span>'}${ring}${spoon}</td>
            <td style="text-align: center"><span class="points">${mpgTeam.points}</span></td>
        `;
        if (!isMobileWindow) {
            rowHTML += `
                <td style="text-align: center">${leagueDay}</td>
            `;
        }
        rowHTML += `
            <td style="text-align: center">${wdl}</td>
        `;
        if (!isMobileWindow) {
            rowHTML += `
                <td style="text-align: center">${mpgTeam.goalAvg}</td>
                <td style="text-align: center">${realGoals}</td>
                <td style="text-align: center">${mpgGoals}</td>
            `;
        }
        rowHTML += `<td style="text-align: center">${lastFiveMatches.innerHTML}</td>`;
        tr.innerHTML = rowHTML;
        return tr;
    }

    createExpandedRow(mpgUser) {
        const tr = document.createElement('tr');
        tr.className = 'expanded-row';
        tr.setAttribute('data-expanded-id', mpgUser.id);

        const td = document.createElement('td');
        td.colSpan = isMobileWindow ? 5 : 9; // Nombre de colonnes dans le tableau principal																																							

        td.innerHTML = `
            <div class="details-panel" style="display: inline-flex">
                <h4>Informations du joueur ${mpgUser.name} (${mpgUser.abbr})</h4>
        `;

        const nbBonusDefault = Array.from(baseBonusDetails.entries()).map(([, [, compteur]]) => compteur).reduce((a, b) => a + b, 0);
        const bonusCount = getBonusCountUpdated(mpgUser.bonusTab);
        const availableBonuses = Array.from(bonusCount.entries()).filter(([, [, compteur]]) => compteur > 0);
        const nbAvailableBonuses = availableBonuses.map(([, [, compteur]]) => compteur).reduce((a, b) => a + b, 0);
        
        let tableHTML = '<table><tr>';

        if (nbAvailableBonuses > 0) {
            tableHTML += `
                <td style="vertical-align: top; padding-right: 16px;">
                    <div style="white-space: nowrap;">Bonus disponible${nbAvailableBonuses > 1 ? "s" : ""} (${nbAvailableBonuses}/${nbBonusDefault})</div>
                    <div id="dispos" style="display: inline-flex; flex-wrap: wrap;">
                        ${availableBonuses.map(([, [description, compteur, linkImg]]) => `
                            <div style="display: inline-flex; align-items: center; gap: 8px; margin: 4px; vertical-align: middle;">
                                ${Array.from({ length: compteur }, 
                                    () => `<img title="${description}" src="${linkImg}" width="36.8" height="48" style="vertical-align: middle;">`).join('')}
                            </div>
                        `).join('')}
                    </div>
                </td>
                `;
        }

        const bonusPlayed = Array.from(mapBonusPlayed.get(mpgUser.id) || []);
        const nbBonusPlayed = bonusPlayed.length;

        if (nbBonusPlayed > 0) {
            tableHTML += `
                <td style="vertical-align: top; padding-right: 16px;">
                    <div style="white-space: nowrap;">Bonus utilisé${nbBonusPlayed > 1 ? "s" : ""} (${nbBonusPlayed}/${nbBonusDefault})</div>
                    <div id="used" style="display: inline-flex; flex-wrap: wrap;">
                        ${bonusPlayed.map((element) => `
                            <div style="display: inline-flex; align-items: center; gap: 8px; margin: 4px; vertical-align: middle;">
                                ${Array.from({ length: 1 },
                                    () => `<img title="${element.info[1]} : contre ${element.adversaire} (J${element.day})" src="${element.info[2]}" width="36.8" height="48" style="vertical-align: middle;">`).join('')}
                            </div>
                        `).join('')}
                    </div>
                </td>
                `;
        }

        const bonusTargeted = mapBonusTargeted.get(mpgUser.id);
            
        if (bonusTargeted?.length > 0) {   
            const targetBonus = Array.from(getBonusTargeted(bonusTargeted));

            // Trier les bonus par journée de championnat
            targetBonus.sort((a, b) => a[1][3].day - b[1][3].day);
            let nbBonusTarget = bonusTargeted.length

            tableHTML += `
                <td style="vertical-align: top; padding-right: 16px;">
                    <div style="white-space: nowrap;">Bonus encaissé${nbBonusTarget > 1 ? "s" : ""} (${nbBonusTarget})</div>
                    <div id="attack" style="display: inline-flex; flex-wrap: wrap;">
                        ${targetBonus.map(([nom, [bKey, libelle, linkImg, tmp]]) => `
                            <div style="display: inline-flex; align-items: center; gap: 8px; margin: 4px; vertical-align: middle;">
                                ${Array.from({ length: 1 }, 
                                    () => `<img title="${libelle} : attaque de ${tmp.nom} (J${tmp.day})" src="${linkImg}" width="36.8" height="48" style="vertical-align: middle;">`).join('')}
                            </div>
                        `).join('')}
                    </div>
                </td>`;
        }

        tableHTML += `</tr></table>`;
        td.innerHTML += tableHTML;

        const nextMatchToPlay = calendarDiv[this.divNum-1]?.filter(item => item.isPlayed === false).slice().shift();
        if (nextMatchToPlay) {
            const teamNextMatch = nextMatchToPlay?.matches.filter(it => it[0] === mpgUser.teamNum || it[1] === mpgUser.teamNum).pop();
            const isHomeMatch = teamNextMatch[0] === mpgUser.teamNum;

            const svgPath = isHomeMatch ? './img/svg/home.svg' : './img/svg/away.svg';
            const svgMatch = _svgCache.get(svgPath);

            const idxVersusTeam = isHomeMatch ? 1 : 0;
            const versusPlayer = teamsOfDivision[this.divNum-1]?.filter(it => it.teamNum === teamNextMatch[idxVersusTeam]).slice().shift();

            td.innerHTML += `<div>Prochain match : ${svgMatch} ${versusPlayer.name}</div>`;
        }

        td.innerHTML += `</div>
            </div>
        `;

        tr.appendChild(td);
        return tr;
    }

    createBonusRow(mpgUser) {
        const tr = document.createElement('tr');
        tr.setAttribute('bonus-id', mpgUser.id);
        tr.style.height = '75px';

        const bonusCount = getBonusCountUpdated(mpgUser.bonusTab);
        const availableBonuses = Array.from(bonusCount.entries()).filter(([nom, [description, compteur]]) => compteur > 0);
        const nbAvailableBonuses = availableBonuses.map(([nom, [description, compteur]]) => compteur).reduce((a, b) => a + b, 0);
        
        const playerName = farmersPlayers().get(mpgUser.MPGuserId)?.name ?? dataLeague.divisions.filter(div => div.seasonNum.toString() === seasonNum && div.divisionNum === this.divNum).slice().shift().teams.filter(t => t.teamNum === mpgUser.teamNum).slice().shift().user.name;

        let tableHTML = `<td class="bonus-player">${mpgUser.name}<br>${playerName !== '' ? '<span class="joueur-name-real">' + playerName + '</span>' : ''}</td>`;

        if (nbAvailableBonuses > 0) {
            tableHTML += `
                <td style="vertical-align: top; padding-right: 0px; max-width: 80px;">
                    <div id="dispos" style="display: inline-flex; flex-wrap: wrap; align-items: center; gap: 3px; margin: 4px; vertical-align: middle;">
                        ${availableBonuses.map(([nom, [description, compteur, linkImg]]) => `
                            ${Array.from({ length: compteur },
                                () => `<img title="${description}" src="${linkImg}" width="18" height="25" style="vertical-align: middle;">`).join('')}
                        `).join('')}
                    </div>
                </td>
                `;
        } else {
            tableHTML += `
                <td style="vertical-align: top; padding-right: 0px; max-width: 80px;">
                    <div id="dispos" style="display: inline-flex; flex-wrap: wrap;">
                        -
                    </div>
                </td>
                `;
        }

        const bonusPlayed = Array.from(mapBonusPlayed.get(mpgUser.id) || []);
        if (bonusPlayed.length > 0) {
            tableHTML += `
                <td style="vertical-align: top; padding-right: 0px; max-width: 80px;">
                    <div id="used" style="display: inline-flex; flex-wrap: wrap; align-items: center; gap: 3px; margin: 4px; vertical-align: middle;">
                        ${bonusPlayed.map((element) => `
                            ${Array.from({ length: 1 },
                                () => `<img title="${element.info[1]} : contre ${element.adversaire} (J${element.day})" src="${element.info[2]}" width="18" height="25" style="vertical-align: middle;">`)}
                        `).join('')}
                    </div>
                </td>
                `;
        } else {
            tableHTML += `
                <td style="vertical-align: top; padding-right: 0px; max-width: 80px;">
                    <div id="used" style="display: inline-flex; flex-wrap: wrap;">
                        -
                    </div>
                </td>
                `;
        }

        const bonusTargeted = mapBonusTargeted.get(mpgUser.id);
        if (bonusTargeted?.length > 0) {   
            const targetBonus = Array.from(getBonusTargeted(bonusTargeted));

            // Trier les bonus par journée de championnat
            targetBonus.sort((a, b) => a[1][3].day - b[1][3].day);

            tableHTML += `
                <td style="vertical-align: top; padding-right: 0px; max-width: 80px;">
                    <div id="attack" style="display: inline-flex; flex-wrap: wrap; align-items: center; gap: 3px; margin: 4px; vertical-align: middle;">
                        ${targetBonus.map(([nom, [bKey, libelle, linkImg, tmp]]) => `
                            ${Array.from({ length: 1 }, 
                                () => `<img title="${libelle} : attaque de ${tmp.nom} (J${tmp.day})" src="${linkImg}" width="18" height="25" style="vertical-align: middle;">`)}
                        `).join('')}
                    </div>
                </td>`;
        } else {
            tableHTML += `
                <td style="vertical-align: top; padding-right: 0px; max-width: 80px;">
                    <div id="attack" style="display: inline-flex; flex-wrap: wrap;">
                        -
                    </div>
                </td>
            `;
        }

        tableHTML += `</tr>`;
        tr.innerHTML += tableHTML;
        return tr;
    }

    createMercato() {
        const containerMercato = document.createElement('div');
        containerMercato.id = `mercato-${this.divNum}`;

        const comparison = document.createElement('section');
        comparison.className = 'player-comparison';
        comparison.setAttribute('aria-labelledby', `player-comparison-title-${this.divNum}`);

        const comparisonTitle = document.createElement('h3');
        comparisonTitle.id = `player-comparison-title-${this.divNum}`;
        comparisonTitle.textContent = 'Comparateur de joueurs';
        comparison.appendChild(comparisonTitle);

        const comparisonHelp = document.createElement('p');
        comparisonHelp.className = 'player-comparison-help';
        comparisonHelp.textContent = 'Sélectionnez 2 ou 3 joueurs dans le tableau pour comparer leurs statistiques.';
        comparison.appendChild(comparisonHelp);

        const comparisonActions = document.createElement('div');
        comparisonActions.className = 'player-comparison-actions';

        const compareButton = document.createElement('button');
        compareButton.className = 'player-comparison-button';
        compareButton.type = 'button';
        compareButton.textContent = 'Comparer la sélection';
        compareButton.disabled = true;
        comparisonActions.appendChild(compareButton);

        const clearButton = document.createElement('button');
        clearButton.className = 'player-comparison-clear';
        clearButton.type = 'button';
        clearButton.textContent = 'Effacer';
        clearButton.disabled = true;
        comparisonActions.appendChild(clearButton);

        const comparisonStatus = document.createElement('span');
        comparisonStatus.className = 'player-comparison-status';
        comparisonStatus.setAttribute('aria-live', 'polite');
        comparisonStatus.textContent = '0/3 joueur sélectionné';
        comparisonActions.appendChild(comparisonStatus);
        comparison.appendChild(comparisonActions);

        const comparisonResult = document.createElement('div');
        comparisonResult.className = 'player-comparison-result';
        comparisonResult.setAttribute('aria-live', 'polite');
        comparisonResult.hidden = true;
        comparison.appendChild(comparisonResult);
        containerMercato.appendChild(comparison);

        const containerFilters = document.createElement('div');
        containerFilters.id = `mercato-filters-${this.divNum}`;
        containerFilters.className = 'mercato-filter-selector';
        containerFilters.style.display = 'flex';
        containerFilters.style.padding = '10px 5px';
        containerFilters.style.gap = '10px';
        containerMercato.appendChild(containerFilters); 

        // Filtrage par acheteur
        const filterBuyerDiv = document.createElement('div');
        filterBuyerDiv.id = `mercato-filter-buyer-${this.divNum}`;
        const filterBuyerInput = document.createElement('input');
        filterBuyerInput.id = `buyerFilter-${this.divNum}`;
        filterBuyerInput.type = 'text';
        filterBuyerInput.placeholder = 'Filtrer par acheteur';
        filterBuyerInput.style.padding = '5px';
        filterBuyerInput.style.width = '200px';
        filterBuyerDiv.appendChild(filterBuyerInput);
        containerFilters.appendChild(filterBuyerDiv);

        // Filtrage par tour de mercato
        const filterTurnDiv = document.createElement('div');
        filterTurnDiv.id = `mercato-filter-turn-${this.divNum}`;
        const filterTurnSelect = document.createElement('select');
        filterTurnSelect.id = `turnFilter-${this.divNum}`;
        filterTurnSelect.className = 'division-pair-select';
        filterTurnSelect.style.padding = '5px';
        filterTurnSelect.style.width = '200px';
        filterTurnSelect.style.height = '33px';

        // Option par défaut
        const optionAll = document.createElement('option');
        optionAll.value = '';
        optionAll.textContent = 'Tous les tours';
        filterTurnSelect.appendChild(optionAll);
        
        // Extraire les valeurs uniques de mercatoTurn
        const uniqueTurns = [...new Set(mercatos[this.divNum - 1]?.map(pl => pl.mercatoTurn) || [])].sort();
        uniqueTurns.forEach(turn => {
            const option = document.createElement('option');
            option.value = turn;
            option.textContent = `Tour ${turn}`;
            filterTurnSelect.appendChild(option);
        });
        
        filterTurnDiv.appendChild(filterTurnSelect);
        containerFilters.appendChild(filterTurnDiv);

        const table = document.createElement('table');
        table.className = 'classement-table mercato-table';

        let tableHTML = `
            <thead>
                <tr>
                    <th style="text-align: center; vertical-align: top; padding-right: 10px;width: 7%">Comparer</th>
                    <th style="vertical-align: top; padding-right: 10px;width: 23%">Joueur (poste)</th>
                    <th style="vertical-align: top; padding-right: 10px;width: 22%">Acheteur</th>
                    <th style="text-align: center; vertical-align: top; padding-right: 10px;width: 11%">Achat (M€)<br>Cote (M€)</th>
                    <th style="text-align: center; vertical-align: top; padding-right: 10px;width: 10%">Buts réels<br>Buts MPG</th>
                    <th style="text-align: center; vertical-align: top; padding-right: 10px;width: 10%">M€/but</th>
                    <th style="text-align: center; vertical-align: top; padding-right: 10px;width: 7%">Nb enchères</th>
                    <th style="text-align: center; vertical-align: top; padding-right: 10px;width: 10%">Note moyenne</th>
                </tr>
            </thead>
            <tbody>
        `;

        mercatos[this.divNum - 1]?.forEach((currentPl, playerIndex) => {
            // Concaténer le prénom et le nom du joueur, en gérant les cas où le prénom pourrait être manquant
            let playerName = currentPl.player.firstname ? currentPl.player.firstname + ' ' : '';
            playerName += currentPl.player.name + ' (' + currentPl.player.fullplace + ')';        

            // Calcul du coût par but
            const totalGoals = currentPl.nbGoal + currentPl.nbMPG;
            const goalPrice = totalGoals ? (currentPl.priceBuy / totalGoals).toFixed(1) : '-';            
            const cote = currentPl.player?.ratings[0]?.rate ?? '0';

            // Construction de la liste des enchères pour le tooltip par order décroissant du prix
            const bids = currentPl.bids?.sort((a, b) => b.price - a.price).map(bid => {
                return `${bid.price} M€ : ${bid.MPGteam.name}`;
            }).join('\n');

            const nbMatchJoues = currentPl.nbTitu + currentPl.nbRemp;
            const noteMoyenne = nbMatchJoues > 0 ? ((currentPl.sumNoteTitu + currentPl.sumNoteRemp) / nbMatchJoues).toFixed(2) : '-';

            tableHTML += `
                <tr>
                    <td class="player-comparison-select">
                        <input type="checkbox" data-player-index="${playerIndex}">
                    </td>
                    <td><div>${playerName}</div></td>
                    <td title="Tour ${currentPl.mercatoTurn}"><div>${currentPl.MPGteam.name}</div></td>
                    <td><div style="text-align: center">${currentPl.priceBuy}<br>${cote}</div></td>
                    <td><div style="text-align: center">${currentPl.nbGoal}<br>${currentPl.nbMPG}</div></td>
                    <td><div style="text-align: center">${goalPrice}</div></td>
                    <td title="${bids}"><div style="text-align: center">${currentPl.mercatoNbBids}</div></td>
                    <td><div style="text-align: center">${noteMoyenne}</div></td>
                </tr>
            `;
        });

        tableHTML += `</tbody>`;
        table.innerHTML += tableHTML;
        const tableWrapper = document.createElement('div');
        tableWrapper.className = 'mercato-table-wrap';
        tableWrapper.appendChild(table);
        containerMercato.appendChild(tableWrapper);

        const playerCheckboxes = Array.from(table.querySelectorAll('input[data-player-index]'));
        const selectedPlayers = new Set();
        const formatValue = (value, suffix = '') => {
            if (value === null || value === undefined || value === '') return '—';
            const number = Number(value);
            return Number.isFinite(number)
                ? `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(number)}${suffix}`
                : String(value);
        };
        const getPlayerName = player => {
            const name = [player?.player?.firstname, player?.player?.name].filter(Boolean).join(' ');
            return name || 'Joueur inconnu';
        };

        const updateComparisonSelection = () => {
            const count = selectedPlayers.size;
            comparisonStatus.textContent = `${count}/3 joueur${count > 1 ? 's' : ''} sélectionné${count > 1 ? 's' : ''}`;
            compareButton.disabled = count < 2;
            clearButton.disabled = count === 0;
            playerCheckboxes.forEach(checkbox => {
                checkbox.disabled = count >= 3 && !checkbox.checked;
            });
            comparisonResult.hidden = true;
            comparisonResult.replaceChildren();
        };

        playerCheckboxes.forEach(checkbox => {
            const playerIndex = Number(checkbox.dataset.playerIndex);
            checkbox.setAttribute(
                'aria-label',
                `Comparer ${getPlayerName(mercatos[this.divNum - 1][playerIndex])}`
            );
            checkbox.addEventListener('change', () => {
                if (checkbox.checked) selectedPlayers.add(playerIndex);
                else selectedPlayers.delete(playerIndex);
                updateComparisonSelection();
            });
        });

        compareButton.addEventListener('click', () => {
            const players = [...selectedPlayers].map(index => mercatos[this.divNum - 1][index]);
            if (players.length < 2 || players.length > 3) return;

            const comparisonTable = document.createElement('table');
            comparisonTable.className = 'classement-table player-comparison-table';
            const thead = document.createElement('thead');
            const headerRow = document.createElement('tr');
            const labelHeader = document.createElement('th');
            labelHeader.scope = 'col';
            labelHeader.textContent = 'Statistique';
            headerRow.appendChild(labelHeader);
            players.forEach(player => {
                const header = document.createElement('th');
                header.scope = 'col';
                header.textContent = getPlayerName(player);
                headerRow.appendChild(header);
            });
            thead.appendChild(headerRow);
            comparisonTable.appendChild(thead);

            const metrics = [
                ['Poste', player => player.player?.fullplace || '—'],
                ['Acheteur', player => player.MPGteam?.name || '—'],
                ['Prix d’achat', player => formatValue(player.priceBuy, ' M€')],
                ['Cote', player => formatValue(player.player?.ratings?.[0]?.rate, ' M€')],
                ['Buts réels', player => formatValue(player.nbGoal)],
                ['Buts MPG', player => formatValue(player.nbMPG)],
                ['Matchs joués', player => formatValue(Number(player.nbTitu || 0) + Number(player.nbRemp || 0))],
                ['Enchères', player => formatValue(player.mercatoNbBids)],
                ['Note moyenne', player => {
                    const matchesPlayed = Number(player.nbTitu || 0) + Number(player.nbRemp || 0);
                    return matchesPlayed > 0
                        ? formatValue(((Number(player.sumNoteTitu) || 0) + (Number(player.sumNoteRemp) || 0)) / matchesPlayed)
                        : '—';
                }],
                ['Coût par but', player => {
                    const goals = Number(player.nbGoal || 0) + Number(player.nbMPG || 0);
                    const price = Number(player.priceBuy);
                    return goals > 0 && Number.isFinite(price)
                        ? formatValue(price / goals, ' M€/but')
                        : '—';
                }]
            ];
            const tbody = document.createElement('tbody');
            metrics.forEach(([label, getValue]) => {
                const row = document.createElement('tr');
                const heading = document.createElement('th');
                heading.scope = 'row';
                heading.textContent = label;
                row.appendChild(heading);
                players.forEach(player => {
                    const cell = document.createElement('td');
                    cell.textContent = getValue(player);
                    row.appendChild(cell);
                });
                tbody.appendChild(row);
            });
            comparisonTable.appendChild(tbody);

            const comparisonTableWrapper = document.createElement('div');
            comparisonTableWrapper.className = 'player-comparison-table-wrap';
            comparisonTableWrapper.appendChild(comparisonTable);

            const resultTitle = document.createElement('h4');
            resultTitle.textContent = 'Comparaison';
            comparisonResult.replaceChildren(resultTitle, comparisonTableWrapper);
            comparisonResult.hidden = false;
        });

        clearButton.addEventListener('click', () => {
            selectedPlayers.clear();
            playerCheckboxes.forEach(checkbox => {
                checkbox.checked = false;
                checkbox.disabled = false;
            });
            updateComparisonSelection();
        });

        // --- tri des colonnes ---
        const sortStates = new Map(); // clé=indice colonne, valeur=asc/desc
        const tbody = table.querySelector('tbody');
        const headers = table.querySelectorAll('th');

        const sortRows = (colIndex) => {
            let ascending = sortStates.get(colIndex) !== 'asc';
            sortStates.set(colIndex, ascending ? 'asc' : 'desc');

            const rowsArray = Array.from(tbody.querySelectorAll('tr'));
            rowsArray.sort((a, b) => {
                const aText = a.cells[colIndex].textContent.trim();
                const bText = b.cells[colIndex].textContent.trim();

                if (colIndex >= 3) { // tri numérique pour les colonnes à partir de "Achat"
                    const aNum = parseFloat(aText);
                    const bNum = parseFloat(bText);
                    if (!isNaN(aNum) && !isNaN(bNum)) {
                        return ascending ? aNum - bNum : bNum - aNum;
                    }
                }
                // fallback tri alphabétique pour les colonnes de texte
                return ascending ? aText.localeCompare(bText) : bText.localeCompare(aText);
            });

            // réinsérer
            rowsArray.forEach(row => tbody.appendChild(row));
        };

        headers.forEach((th, index) => {
            if (index === 0) return;
            th.style.cursor = 'pointer';
            th.addEventListener('click', () => sortRows(index));
        });
        // -----------------------

        // Fonction pour appliquer les deux filtres ensemble
        const applyFilters = () => {
            const buyerFilterValue = filterBuyerInput.value.toLowerCase();
            const turnFilterValue = filterTurnSelect.value;
            const rows = tbody.querySelectorAll('tr');
            
            rows.forEach(row => {
                const buyerCell = row.cells[2]; // Colonne Acheteur
                const buyerText = buyerCell ? buyerCell.textContent : '';
                
                // Vérifier le filtre sur l'acheteur
                const buyerMatch = buyerText.toLowerCase().includes(buyerFilterValue);
                
                // Extraire et vérifier le tour
                const buyerTitle = buyerCell ? buyerCell.title : '';
                const turnMatch = buyerTitle.match(/Tour (\d+)$/);
                const turn = turnMatch ? turnMatch[1] : '';
                const turnFilter = turnFilterValue === '' ? true : turn === turnFilterValue;
                
                // Afficher la ligne seulement si TOUS les deux critères sont satisfaits
                if (buyerMatch && turnFilter) {
                    row.style.display = '';
                } else {
                    row.style.display = 'none';
                }
            });
        };

        // Ajouter les événements de filtrage qui appliquent les deux filtres ensemble
        filterBuyerInput.addEventListener('input', applyFilters);
        filterTurnSelect.addEventListener('change', applyFilters);

        return containerMercato;
    }

    createResults(divNum) {
        const elDiv = document.createElement('div');

        let tableHTML = `<div class="match-date-group">`;
        calendarDiv[divNum - 1].forEach(matches => tableHTML += this.createHtmlDayMatch(matches));
        tableHTML += `</div>`;
        elDiv.innerHTML += tableHTML;
        return elDiv;
    }

    createNextDayMatch(divNum) {
        let last;

        let nextMatchDays = calendarDiv[divNum - 1]
            .filter(day => !day.isPlayed)
            .filter(day => !(day.isPlayoffs && day.matches.length === 0));
        
        if (nextMatchDays.length === 1) {
            last = nextMatchDays.slice().shift();
        }

        if (!last) {
            nextMatchDays = calendarDiv[divNum - 1].filter(day => !day.isPlayed && !day.isPlayoffs);
            if (nextMatchDays.length > 1) {
                last = nextMatchDays.slice().shift();
            }

            if (!last) {
                nextMatchDays = calendarDiv[divNum - 1].filter(day => !(day.isPlayoffs && day.matches.length === 0));
                if (nextMatchDays.length > 1) {
                    last = nextMatchDays.slice().reverse().shift();
                } else {
                    last = nextMatchDays.slice().shift();
                }
            }
        }
        
        let tableHTML = `<div class="match-date-group">`;
        const elDiv = document.createElement('div');

        if (!last) {
            tableHTML += `<div class="match-date-header">Aucun match à venir</div>`;
            tableHTML += `</div>`;
            elDiv.innerHTML += tableHTML;
            return elDiv;
        } else {
            tableHTML += this.createHtmlDayMatch(last);
        }

        tableHTML += `</div>`;
        elDiv.innerHTML += tableHTML;
        return elDiv;
    }

    createHtmlDayMatch(matchDay) {
        // Formater au format "MM/JJ" les dates de la journée de championnat
        const plage = datesJourneesMap.get("Matchday " + matchDay.realGameWeek)?.flatMap(date => {
            const options = { month: 'numeric', day: 'numeric' };
            return new Date(date).toLocaleDateString('fr-FR', options);
        });

        // Afficher la plage de dates ou la date simple
        let dayDates = undefined; 
        if (plage && plage.length > 1) {
            dayDates = `${plage[0]} au ${plage[plage.length - 1]}`;
        } else if (plage && plage.length === 1) {
            dayDates = `${plage[0]}`;
        }
        let tableHTML = `<div class="match-date-header">Journée ${matchDay.gameWeek} - ${dayDates}</div>`;

        if (matchDay.isPlayoffs) {
            tableHTML += `<div style="text-align: center">(playoffs)</div>`;
        }

        matchDay?.matches.forEach(journee => {
            const mpgTeamHome = this.data.teams.filter(team => team.teamNum === journee.homePlayer.teamNum).slice().shift();
            const firstnameHome = farmersPlayers().get(mpgTeamHome.MPGuserId)?.name ?? 
                dataLeague.divisions.filter(div => div.seasonNum.toString() === seasonNum && div.divisionNum === this.divNum).slice().shift().teams.filter(t => t.teamNum === mpgTeamHome.teamNum).slice().shift().user.name;

            const mpgTeamAway = this.data.teams.filter(team => team.teamNum === journee.awayPlayer.teamNum).slice().shift();
            const firstnameAway = farmersPlayers().get(mpgTeamAway.MPGuserId)?.name ?? 
                dataLeague.divisions.filter(div => div.seasonNum.toString() === seasonNum && div.divisionNum === this.divNum).slice().shift().teams.filter(t => t.teamNum === mpgTeamAway.teamNum).slice().shift().user.name;

            let bonusHomeImg = '';
            let bonusAwayImg = '';
            if (matchDay.isPlayed) {
                mapBonusPlayed.get(mpgTeamHome.id)
                    .filter(bonus => bonus.teamNum === mpgTeamHome.teamNum)
                    .filter(bonus => bonus.day === matchDay.gameWeek)
                    .forEach(bonus => {
                        bonusHomeImg = '<img title="'+ bonus.info[1] +'" src="'+ bonus.info[2] +'" width="25" height="34" style="vertical-align: middle;"></img>';
                });

                mapBonusPlayed.get(mpgTeamAway.id)
                    .filter(bonus => bonus.teamNum === mpgTeamAway.teamNum)
                    .filter(bonus => bonus.day === matchDay.gameWeek)
                    .forEach(bonus => {
                        bonusAwayImg = '<img title="'+ bonus.info[1] +'" src="'+ bonus.info[2] +'" width="25" height="34" style="vertical-align: middle;"></img>';
                });
            }

            document.querySelector('#toggleScorersButton').checked = showAddons;
            let displayMode = showAddons ? 'flex' : 'none';

            tableHTML += `
                <div style="display: flex; flex-direction: column; padding-bottom: 30px; row-gap: 2px;">
                    <div class="match-content">
                        <div class="team-section-home">
                            <div class="team-name" style="padding-right: 5px">${bonusHomeImg}</div>
                            <div class="team-name">${journee.homePlayer.name}<br><span class="joueur-name-real">${firstnameHome}</span></div>
                        </div>
                        <div class="match-score">${journee.scoreHome ?? ''} - ${journee.scoreAway ?? ''}</div>
                        <div class="team-section-away">
                            <div class="team-name-away">${journee.awayPlayer.name}<br><span class="joueur-name-real">${firstnameAway}</span></div>
                            <div class="team-name" style="padding-left: 5px;">${bonusAwayImg}</div>
                        </div>
                    </div>
                    <div id="scorersContainer" style="flex-direction: row;display: ${displayMode};"/>
                        <div class="team-section-home" style="align-items: flex-start;">
                            <div class="team-name" style="padding-right: 10px; display: flex; flex-direction: column; row-gap: 1px;">${createScorerElements(journee.homeScorers, true)}</div>
                        </div>
                        <div class=""></div>
                        <div class="team-section-away" style="align-items: flex-start;">
                            <div class="team-name-away" style="padding-left: 10px; display: flex; flex-direction: column; row-gap: 1px;">${createScorerElements(journee.awayScorers, false)}</div>
                        </div>
                    </div>
                    <div id="badgesContainer" style="flex-direction: row;display: ${displayMode};"/>
                        <div class="team-section-home" style="align-items: flex-start;">
                            <div class="team-name" style="padding-right: 10px; display: flex; flex-direction: row; column-gap: 2px;">${createBadgeImageElements(journee.homeBadges)}</div>
                        </div>
                        <div class=""></div>
                        <div class="team-section-away" style="align-items: flex-start;">
                            <div class="team-name-away" style="padding-left: 10px; display: flex; flex-direction: row; column-gap: 2px;">${createBadgeImageElements(journee.awayBadges)}</div>
                        </div>
                    </div>
                </div>
            `;
        });
        
        return tableHTML;
    }

    attachEventListeners() {
        // Créer une référence à la fonction handler pour pouvoir la supprimer plus tard
        this.clickHandler = (e) => {
            e.preventDefault();
            const shirtButton = e.target.closest('.club-shirt-button');
            if (shirtButton) {
                e.stopPropagation();
                const row = shirtButton.closest('.data-row');
                const team = this.data.teams.find(item => item.id === parseInt(row?.getAttribute('data-row-id')));
                if (team) {
                    openShirtPreview(shirtButton.querySelector('.club-shirt').src, team.name);
                }
                return;
            }
            const profileButton = e.target.closest('.team-profile-open');
            if (profileButton) {
                e.stopPropagation();
                const row = profileButton.closest('.data-row');
                const rowId = row?.getAttribute('data-row-id');
                const team = this.data.teams.find(item => String(item.id) === String(rowId));
                if (team) {
                    const rank = this.data.teams.findIndex(item => String(item.id) === String(rowId)) + 1;
                    openTeamProfile(team, this.divNum, rank, this.data.teams);
                }
                return;
            }
            const dataRow = e.target.closest('.data-row');
            if (dataRow) {
                const rowId = parseInt(dataRow.getAttribute('data-row-id'));
                this.handleRowClick(rowId, dataRow);
            }
        };
        // Attacher l'événement avec la référence stockée
        this.container.addEventListener('click', this.clickHandler);}

    handleRowClick(rowId, rowElement) {
        // Fermer la ligne actuellement étendue si elle existe et est différente
        if (currentExpandedRowId && currentExpandedRowId !== rowId) {
            this.closeExpandedRow(currentExpandedRowId);
        }

        // Vérifier si la ligne cliquée est déjà étendue
        const existingExpandedRow = document.querySelector(`[data-expanded-id="${rowId}"]`);

        if (existingExpandedRow) {
            // Fermer la ligne étendue
            this.closeExpandedRow(rowId);
            currentExpandedRowId = null;
        } else {
            const mpgTeam = this.data.teams.find(item => item.id === rowId);
            if (!mpgTeam) {
                console.error('Équipe non trouvée pour l\'ID:', rowId);
                return;
            }
            // Ouvrir la nouvelle ligne étendue
            const expandedRow = this.createExpandedRow(mpgTeam);
            rowElement.after(expandedRow);
            rowElement.classList.add('expanded');
            currentExpandedRowId = rowId;
        }
    }

    closeExpandedRow(rowId) {
        const expandedRow = document.querySelector(`[data-expanded-id="${rowId}"]`);
        const dataRow = document.querySelector(`[data-row-id="${rowId}"]`);

        if (expandedRow) {
            expandedRow.classList.add('fadeOut');
            setTimeout(() => {
                expandedRow.remove();
                if (dataRow) {
                    dataRow.classList.remove('expanded');
                }
            }, 200);
        }
    }

    // Méthodes utilitaires pour ajouter/supprimer des lignes
    addRow(newRowData) {
        this.data.push(newRowData);
        this.render();
        this.attachEventListeners();
    }

    removeRow(rowId) {
        this.data = this.data.filter(item => item.id !== rowId);
        this.closeExpandedRow(rowId);
        this.render();
        this.attachEventListeners();
    }

    updateRow(rowId, newData) {
        const index = this.data.findIndex(item => item.id === rowId);
        if (index !== -1) {
            this.data[index] = { ...this.data[index], ...newData };
            this.render();
            this.attachEventListeners();
        }
    }
}

const createIconElement = (title, labelId, svgPath) => {
    const div = document.createElement('div');
    div.setAttribute('aria-labelledby', labelId);
    div.innerHTML = `<span title="${title}">${_svgCache.get(svgPath) || ''}</span>`;
    return div;
};

const createNotPlayedIconElement = () => {
    return createIconElement('', 'validation-notplayed', './img/svg/notplayed-icon.svg');
};

const createSuccessIconElement = (title) => {
    return createIconElement(title, 'validation-success', './img/svg/victory-icon.svg');
};

const createNulIconElement = (title) => {
    return createIconElement(title, 'validation-nul', './img/svg/draw-icon.svg');
};

const createDefeatIconElement = (title) => {
    return createIconElement(title, 'validation-defeat', './img/svg/loss-icon.svg');
};

const createScorerElements = (scorersMap, homeDisplay) => {
    let html = '';

    for (const [player, { mpg, csc, goals }] of scorersMap) {
        // Adapter la couleur en fonction du type de but (MPG ou réel et CSC) 
        let playerStyle = mpg === true ? 'color: green;' : csc === true ? 'color: red;' : '';
        let imgBallon = mpg === true ? 'ballon-icon-green' : csc === true ? 'ballon-icon-red' : 'ballon-icon';

        const htmlPlayer = `<span style="margin-right: 3px; vertical-align: middle;">${player}</span>`;

        // Ajouter une icône de ballon pour chaque but marqué
        let htmlGoals = Array.from({ length: goals }, () => `<img src="./img/svg/${imgBallon}.svg" width="16" height="16" style="vertical-align: middle; margin-right: 3px;">`).join('');

        html += `<div style="${playerStyle}font-size: 80%;">`;

        html += homeDisplay ? `${htmlPlayer}${htmlGoals}</div>` : `${htmlGoals}${htmlPlayer}</div>`;
    }

    return html;
};

async function fetchMpgPlayersLigue1() {
    try {
        let API_MPG_PLAYERS_LIGUE_1 = 'https://api.mpg.football/api/data/championship-players-pool/1';
        const response = await fetch(API_MPG_PLAYERS_LIGUE_1);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json() || [];
        poolPlayersMPGLigue1 = data?.poolPlayers || [];
    } catch (error) {
        console.error('Récupération des joueurs MPG de Ligue 1 en erreur : ', error);
    }
}

async function fetchMpgPlayersLigue2() {
    try {
        let API_MPG_PLAYERS_LIGUE_2 = 'https://api.mpg.football/api/data/championship-players-pool/4';
        const response = await fetch(API_MPG_PLAYERS_LIGUE_2);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json() || [];
        poolPlayersMPGLigue2 = data?.poolPlayers || [];
    } catch (error) {
        console.error('Récupération des joueurs MPG de Ligue 2 en erreur : ', error);
    }
}

async function  fetchMpgStatsPlayersLigue1() {

    try {
        let API_MPGSTATS_PLAYERS_LIGUE_1 = 'https://backend.mpgstats.fr/leagues/players/Ligue-1.json';
        const response = await fetch(API_MPGSTATS_PLAYERS_LIGUE_1);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json() || [];
        poolPlayersMpgStatsLigue1 = data?.p || [];

        // Créer un index pour accéder rapidement aux joueurs par leur clé "k"
        poolPlayersMpgStatsLigue1ByK = Object.fromEntries(Object.values(poolPlayersMpgStatsLigue1).map(p => [p.k, p]));
    } catch (error) {
        console.error('Récupération des joueurs MPGStats de Ligue 1 en erreur : ', error);
    }

}

async function  fetchMpgStatsPlayersLigue2() {

    try {
        let API_MPGSTATS_PLAYERS_LIGUE_2 = 'https://backend.mpgstats.fr/leagues/players/Ligue-2.json';
        const response = await fetch(API_MPGSTATS_PLAYERS_LIGUE_2);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json() || [];
        poolPlayersMpgStatsLigue2 = data?.p || [];

        // Créer un index pour accéder rapidement aux joueurs par leur clé "k"
        poolPlayersMpgStatsLigue2ByK = Object.fromEntries(Object.values(poolPlayersMpgStatsLigue2).map(p => [p.k, p]));
    } catch (error) {
        console.error('Récupération des joueurs MPGStats de Ligue 2 en erreur : ', error);
    }

}

async function fetchMpgLeague() {
    try {
        let API_URL_LEAGUE = 'https://api.mlnstats.com/mpgleague/league/' + codeLeague;
        const response = await fetch(API_URL_LEAGUE);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        dataLeague = await response.json();

        if(dataLeague?.error === 'championshipNotManaged') {
            throw new Error('Championnat non géré par la source de données.');
        }
        else if(dataLeague?.error === 'notFetchable') {
            throw new Error('Ligue non trouvée. Vérifiez le code de la ligue.');
        } else {
            cleanName = dataLeague?.league.cleanName;
            seasonNum = seasonNumChoice || dataLeague?.seasonNum?.toString() || "1";

            // Déterminer la quantité de divisions de la saison courante
            const divisionsForSeason = (dataLeague.divisions || []).filter(div => div.seasonNum.toString() === seasonNum);
            nbDivisionsForSeason = divisionsForSeason.length;

            if (nbDivisionsForSeason === 0) {
                throw new Error(`Aucune division disponible pour la saison ${seasonNum} de cette ligue !`);
            }
            
            // Lister les saisons disponibles pour la ligue
            const seasonsSet = new Set();
            (dataLeague.divisions || []).forEach(div => {
                seasonsSet.add(div.seasonNum.toString());
            });
            availableSeasons = Array.from(seasonsSet).sort((a, b) => b - a);

            // Ajouter les options de saison dans le selecteur
            const seasonSelect = document.getElementById('seasonSelect');
            seasonSelect.innerHTML = '';
            seasonSelect.className = 'division-pair-select';
            availableSeasons.forEach(season => {
                const option = document.createElement('option');
                option.value = season;
                option.textContent = `Saison ${season}`;
                option.className = 'division-pair-select';
                if (season === seasonNum) {
                    option.selected = true;
                }
                seasonSelect.appendChild(option);
            });

            // Extraire les dates de début et de fin de la saison de l'une des divisions (en supposant qu'elles sont les mêmes pour toutes les divisions de la même saison)
            const divisionForSeasonNum = dataLeague.divisions.filter(div => div.seasonNum.toString() === seasonNum).slice().shift();
            if (divisionForSeasonNum) {
                const seasonStartYear = new Date(divisionForSeasonNum.season.dateBegin).getFullYear();
                const seasonEndYear = new Date(divisionForSeasonNum.season.dateEnd).getFullYear();
                // Formater la saison au format "YYYY-YY" pour appeler l'api openfootball
                season_fr1 = `${seasonStartYear}-${seasonEndYear.toString().slice(-2)}`;
            }

            displayLeague(dataLeague);
        }
    } catch (error) {
        const leagueTitle = document.getElementById('leagueTitle');
        if (leagueTitle) leagueTitle.textContent = '';
        contentDisplay(); // Afficher le contenu même en cas d'erreur
        showError(`Impossible de charger les données de la ligue ${codeLeague} : ${error.message}`);
        throw error; // Rejeter la promesse pour indiquer l'échec
    }
}

function displayLeague(dataLeague) {
    const leagueTitle = document.getElementById('leagueTitle');
    if (!leagueTitle) return;
    const leagueName = dataLeague?.name
        || dataLeague?.league?.name
        || dataLeague?.league?.cleanName
        || cleanName
        || '';
    leagueTitle.textContent = leagueName;
}

function loadLeague(newLeagueCode) {
    if (!newLeagueCode || newLeagueCode.trim() === '') {
        showError('Veuillez entrer un code de ligue valide.');
        return;
    }

    document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
    showLoading();

    codeLeague = newLeagueCode.trim().toUpperCase();

    fetchMpgLeague()
        .then(() => fetchLigue1Matches())
        .then(() => {
            // Basculer vers le tableau de bord
            document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
            const dashboardTabButton = document.querySelector('.tab-button[data-tab="dashboard"]');
            dashboardTabButton.classList.add('active');
            document.getElementById('dashboard-tab').classList.add('active');

            nbPlayers = 0;
            mapBonusTargeted.clear();
            mapBonusPlayed.clear();
            currentExpandedRowId = null;

            // Nettoyer les anciens composants ExpandableTable
            expandableTables.forEach(table => {
                if (table && typeof table.destroy === 'function') {
                    table.destroy();
                }
            });
            expandableTables = [];

            document.getElementById('content').style.display = 'none';
            document.getElementById('error').style.display = 'none';
            showLoading();
            
            initializeData();
        })
        .catch((error) => {
            const cfgTabButton = document.querySelector('.tab-button[data-tab="cfg"]');
            cfgTabButton.classList.add('active');
            document.getElementById('cfg-tab').classList.add('active');
            throw error; // Propager l'erreur pour arrêter le processus
        });
}

function bonusDetails() {
    const bonusMap = new Map();
    if (bonusesRules.valise)
        bonusMap.set("valise", ["Valise à Nanard", bonusesRules.valise, "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/image_c8a2c4971c.png"]);
    if (bonusesRules.uber)
        bonusMap.set("uber", ["McDo+", bonusesRules.uber, "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/mcdo_XNSJJIK_7_4d86759c68.png"]);
    if (bonusesRules.suarez)
        bonusMap.set("suarez", ["Suarez", bonusesRules.suarez, "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/image_73c40fcf0f.png"]);
    if (bonusesRules.zahia)
        bonusMap.set("zahia", ["Zahia", bonusesRules.zahia, "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/image_587179007b.png"]);
    if (bonusesRules.miroir)
        bonusMap.set("miroir", ["Miroir", bonusesRules.miroir, "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/miroir_DPKQOLRY_3fa41cbb7a.png"]);
    if (bonusesRules.tonton)
        bonusMap.set("tonton", ["Tonton Pat'", bonusesRules.tonton, "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/image_45de0b018a.png"]);
    if (bonusesRules.chapron)
        bonusMap.set("chapron", ["Chapron rouge", bonusesRules.chapron, "./img/png/chapron-R33B47FK.png"]);
    if (bonusesRules.decat)
        bonusMap.set("decat", ["4 Decat", bonusesRules.decat, "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/image_8b62f75294.png"]);
    if (bonusesRules.cheat)
        bonusMap.set("cheat", ["Cheat Code 18-26", bonusesRules.cheat, "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/cheat_Code_RQGFVQYS_c1cf552f40.webp"]);

    return bonusMap;
}

function bonusList() {
    const bonus = [];
    bonus.push(["captain", "Capitaine", ""]);
    bonus.push(["valise", "Valise à Nanard", "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/image_c8a2c4971c.png"]);
    bonus.push(["uber", "McDo+", "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/mcdo_XNSJJIK_7_4d86759c68.png"]);
    bonus.push(["suarez", "Suarez", "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/image_73c40fcf0f.png"]);
    bonus.push(["zahia", "Zahia", "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/image_587179007b.png"]);
    bonus.push(["miroir", "Miroir", "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/miroir_DPKQOLRY_3fa41cbb7a.png"]);
    bonus.push(["chapron", "Chapron", "./img/png/chapron-R33B47FK.png"]);
    bonus.push(["tonton", "Tonton Pat'", "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/image_45de0b018a.png"]);
    bonus.push(["4def", "4 Défenseurs", ""]);
    bonus.push(["5def", "5 Défenseurs", ""]);
    bonus.push(["decat", "4 Decat", "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/image_8b62f75294.png"]);
    bonus.push(["cheat", "Cheat Code 18-26", "https://s3.eu-west-3.amazonaws.com/ligue1.image/cms/cheat_Code_RQGFVQYS_c1cf552f40.webp"]);
    return Object.freeze(bonus);
}

// Map dont la clé est division.teams[x].MPGuserId associée au prénom du joueur MPG
function farmersPlayers() {
    const mapPlayerNames = new Map();

    mapPlayerNames.set(188049, { name: 'Yannick', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/035ab81c-aa20-46ac-ba25-1d431c69c49e.png' });
    mapPlayerNames.set(3535140, { name: 'Jérôme', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/9dfc8e46-aac2-4301-ac6f-293a06cffc5c.png' });
    mapPlayerNames.set(649848, { name: 'Vincent', image: './img/maillots/jersey_srfc.png' });
    mapPlayerNames.set(5142264, { name: 'Richard', image: 'https://s3-eu-west-3.amazonaws.com/jersey.mpg.football/back/jersey_0_1561644815086_temp.png' });
    mapPlayerNames.set(3536346, { name: 'David', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/4b51b45f-46fb-4cf3-912a-4b8be7b12eda.png' });
    mapPlayerNames.set(521473, { name: 'Robin', image: './img/maillots/jersey_fcn.png' });
    mapPlayerNames.set(6429552, { name: 'Benoît', image: 'https://s3-eu-west-3.amazonaws.com/jersey.mpg.football/back/jersey_0_1561644815086_temp.png' });
    mapPlayerNames.set(6430884, { name: 'Julien', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/e4c842f3-3cd1-4328-bc11-6df52e8b5675.png' });
    mapPlayerNames.set(5892169, { name: 'Nicolas', image: 'https://s3-eu-west-3.amazonaws.com/jersey.mpg.football/back/jersey_0_1561644815086_temp.png' });
    mapPlayerNames.set(1497344, { name: 'Antoine P.', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/9dfc8e46-aac2-4301-ac6f-293a06cffc5c.png' });
    mapPlayerNames.set(1519479, { name: 'Jean-Philippe', image: './img/maillots/jersey_pigs.png' });
    mapPlayerNames.set(6429841, { name: 'Stéphane', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/9dfc8e46-aac2-4301-ac6f-293a06cffc5c.png' });
    mapPlayerNames.set(7143201, { name: 'Charlotte B.', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/9dfc8e46-aac2-4301-ac6f-293a06cffc5c.png' });
    mapPlayerNames.set(7206496, { name: 'Leïla', image: 'https://s3-eu-west-3.amazonaws.com/jersey.mpg.football/back/jersey_0_1561645596440_temp.png' });
    mapPlayerNames.set(6942448, { name: 'Thomas', image: 'https://s3-eu-west-3.amazonaws.com/jersey.mpg.football/back/jersey_0_1561646533972_temp.png' });
    mapPlayerNames.set(6742055, { name: 'Antoine C.', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/3aeeaefb-5ffa-4be8-97b8-57df90efede9.png' });
    mapPlayerNames.set(3536318, { name: 'Paul', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/9dfc8e46-aac2-4301-ac6f-293a06cffc5c.png' });
    mapPlayerNames.set(1905716, { name: 'Audric', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/9dfc8e46-aac2-4301-ac6f-293a06cffc5c.png' });
    mapPlayerNames.set(4995952, { name: 'Christelle', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/9dfc8e46-aac2-4301-ac6f-293a06cffc5c.png' });
    mapPlayerNames.set(382722, { name: 'Simon', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/9dfc8e46-aac2-4301-ac6f-293a06cffc5c.png' });
    mapPlayerNames.set(4895077, { name: 'Axel', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/9dfc8e46-aac2-4301-ac6f-293a06cffc5c.png' });
    mapPlayerNames.set(5026495, { name: 'Mikael', image: 'https://s3.eu-west-1.amazonaws.com/image.mpg/prod/9dfc8e46-aac2-4301-ac6f-293a06cffc5c.png' });
    mapPlayerNames.set(7726375, { name: 'Cyrille', image: 'https://s3-eu-west-3.amazonaws.com/jersey.mpg.football/back/jersey_0_1603363097448_temp.png' });
    mapPlayerNames.set(7931768, { name: 'Charlotte D.', image: 'https://s3-eu-west-3.amazonaws.com/jersey.mpg.football/back/jersey_0_1561645596440_temp.png' });
    mapPlayerNames.set(13571261, { name: 'Aurore', image: './img/maillots/csc_toulouse.png' });

    return mapPlayerNames;
}

function formatGP(goalGP) {
    return (goalGP > 0 ? '+' : '') + goalGP;
}

function formatGC(goalGC) {
    return (goalGC > 0 ? '-' : '') + goalGC;
}

function getBonusCountUpdated(bonusTab) {
    const detailsBonus = new Map(
        [...baseBonusDetails.entries()].map(([key, value]) => [key, [value[0], value[1], value[2]]])
    );

    // Décrémenter le compteur de chacun des bonus joués
    Object.entries(bonusTab)
        .forEach(([key, value]) => {
            const detail = detailsBonus.get(key);
            if (detail) {
                detail[1] -= value;
            }
        });

    return detailsBonus;
}

function getBonusTargeted(bonusTab) {
    const setBonus = bonusList();

    return new Map(
        Object.entries(bonusTab)
            .map(([key, value]) => {
                const detail = setBonus[value.bonus[0]];
                return [key, [...detail, value]];
            })
    );
}

function formatBonusTitle(bonusTab) {
    const bonusCount = getBonusCountUpdated(bonusTab);

    const remainingBonuses = [...bonusCount.values()]
        .filter(([nom, compteur]) => compteur > 0)
        .map(([nom, compteur]) => `${nom} (${compteur})`)
        .join(' - ');

    const nbBonusDefault = [...baseBonusDetails.values()]
        .reduce((sum, [description, compteur]) => sum + compteur, 0);

    const bonusDispos = [...bonusCount.values()].filter(([description, compteur]) => compteur > 0);
    const nbBonusDispos = bonusDispos.reduce((sum, [description, compteur]) => sum + compteur, 0);

    return remainingBonuses.length > 0
        ? `Bonus disponibles (${nbBonusDispos}/${nbBonusDefault}) : ${remainingBonuses}`
        : "Aucun bonus disponible !";
}

function contentDisplay() {
    hideLoading();
    document.getElementById('content').style.display = 'block';
}

function hideLoading() {
    document.getElementById('loading').style.display = 'none';
}

function showLoading() {
    document.getElementById('loading').style.display = 'block';
}

function hideLoadingClassement() {
    document.getElementById('loadingClassement').style.display = 'none';
}

function showLoadingClassement() {
    document.getElementById('loadingClassement').style.display = 'block';
}

function hideLoadingByType(type) {
    document.getElementById('loading' + type).style.display = 'none';
}

function showLoadingByType(type) {
    document.getElementById('loading' + type).style.display = 'block';
}

function showError(message = 'Erreur lors du chargement des données. Veuillez réessayer.') {
    hideLoading();
    const errorDiv = document.getElementById('error');
    errorDiv.textContent = message;
    errorDiv.style.display = 'block';
}

// Gestion du clic sur les codes de ligue
document.querySelectorAll('.league-code-btn').forEach(button => {
    button.addEventListener('click', function() {
        const code = this.getAttribute('data-code');
        const input = document.getElementById('leagueCodeInput');
        input.value = code;
        
        // Déclencher la soumission du formulaire
        document.querySelector('#leagueForm button[type="submit"]').click();
    });
});

document.addEventListener('DOMContentLoaded', () => {
    // Charger les composants SVG
    loadSvgComponents();

    prefetchSvg('./img/svg/home.svg');
    prefetchSvg('./img/svg/away.svg');
    prefetchSvg('./img/svg/notplayed-icon.svg');
    
    // Gestion du formulaire de sélection de ligue
    document.getElementById('leagueForm').addEventListener('submit', (e) => {
        e.preventDefault();
        document.getElementById('error').style.display = 'none';  // Cacher les erreurs précédentes
        const input = document.getElementById('leagueCodeInput');
        seasonNumChoice = null; // Réinitialiser le choix de saison lors du changement de ligue

        try {
            loadLeague(input.value);
        }          
        catch(error) {
            document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
            const cfgTabButton = document.querySelector('.tab-button[data-tab="cfg"]');
            cfgTabButton.classList.add('active');
            document.getElementById('cfg-tab').classList.add('active');

            console.error('Erreur lors du chargement de la ligue:', error);
        }
    });

    // Gestion du formulaire de sélection de la saison
    document.getElementById('seasonSelect').addEventListener('change', (e) => {
        e.preventDefault();
        document.getElementById('error').style.display = 'none';  // Cacher les erreurs précédentes
        const input = document.getElementById('seasonSelect');
        
        try {
            seasonNumChoice = input.value;
            loadLeague(codeLeague);
        }
        catch(error) {
            document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
            const cfgTabButton = document.querySelector('.tab-button[data-tab="cfg"]');
            cfgTabButton.classList.add('active');
            document.getElementById('cfg-tab').classList.add('active');

            console.error('Erreur lors du chargement de la ligue:', error);
        }
    });

    // Gestion du formulaire de sélection d'une ligue connue
    document.getElementById('otherLeaguesSelect').addEventListener('change', (e) => {
        e.preventDefault();
        document.getElementById('error').style.display = 'none';  // Cacher les erreurs précédentes
        const input = document.getElementById('otherLeaguesSelect');
        
        try {
            seasonNumChoice = null;
            loadLeague(input.value);
        }
        catch(error) {
            document.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
            const cfgTabButton = document.querySelector('.tab-button[data-tab="cfg"]');
            cfgTabButton.classList.add('active');
            document.getElementById('cfg-tab').classList.add('active');

            console.error('Erreur lors du chargement de la ligue:', error);
        }
    });

});

// Gestion du sous-menu avec clic si nécessaire
document.querySelectorAll('.submenu button').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tab = btn.dataset.tab;
        showTab(tab);
    });
});

function showTab(tabName) {
    document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
    document.getElementById(tabName + '-tab').classList.add('active');
}

async function fetchLigue1Matches() {
    datesJourneesMap = new Map();

    const URL = `https://raw.githubusercontent.com/openfootball/football.json/master/${season_fr1}/fr.1.json`;
    const resOpenfootballFr1 = await fetch(URL);
    if(resOpenfootballFr1.ok) {
        const dataOpenfootballFr1 = await resOpenfootballFr1.json();

        // Créer une map des journées de championnat pour avoir les dates associées à chaque journée (round : "Matchday 1", "Matchday 2", etc.)
        dataOpenfootballFr1.matches.forEach(match => {
            const round = match.round;
            const date = match.date;
            if (round && date) {
                // Ne pas garder les dates identiques pour une même journée
                datesJourneesMap.set(round, datesJourneesMap.get(round) ? Array.from(new Set([...datesJourneesMap.get(round), date])) : [date]);
            }
        });

        // Dans la map datesJourneesMap, pour chaque clé, afin d'avoir la plage de dates, retirer les éléments qui ne sont pas en première ou dernière position
        datesJourneesMap.forEach((dates, round) => {
            if (dates.length > 2) {
                // Garder uniquement la première et la dernière date, en retirant les doublons
                const uniqueDates = Array.from(new Set(dates));
                // Trier les dates pour s'assurer que la première et la dernière sont correctes
                uniqueDates.sort((a, b) => new Date(a) - new Date(b));
                datesJourneesMap.set(round, [uniqueDates[0], uniqueDates[uniqueDates.length - 1]]);        
            }
        });
    }
}

displayTechnicalData();

// Précharger les données des joueurs de Ligue 1 référencés dans MPGStats
fetchMpgStatsPlayersLigue1();
// Précharger les données des joueurs de Ligue 2 référencés dans MPGStats
fetchMpgStatsPlayersLigue2();

// Précharger les données des joueurs de Ligue 1 référencés dans MPG
fetchMpgPlayersLigue1();
// Précharger les données des joueurs de Ligue 2 référencés dans MPG
fetchMpgPlayersLigue2();

// Chargement initial
fetchMpgLeague()
    .then(() => fetchLigue1Matches())
    .then(() => {    
        // Initialiser les données des divisions
        initializeData();
    });


// Fonction pour afficher/masquer les buteurs/badges dans le calendrier de la Ligue MPG
function displayResultsAddons() {
    showAddons = !showAddons;
    const scorersElements = document.querySelectorAll('#scorersContainer, #badgesContainer');
    scorersElements.forEach(element => {
        element.style.display = showAddons ? 'flex' : 'none';
    });
}
