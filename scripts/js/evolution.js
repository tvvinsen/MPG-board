// =====================================================================
// Évolution du classement — onglet "📈 Évolution"
// -----------------------------------------------------------------------
// Reconstitue les positions intermédiaires depuis les résultats historiques
// et affiche une courbe SVG sans dépendance.
// =====================================================================

const EVOLUTION_COLORS = [
    '#003d7a', '#e63946', '#2a9d8f', '#f4a300', '#8338ec',
    '#ff6b6b', '#06d6a0', '#118ab2', '#ef476f', '#7209b7',
    '#ffb703', '#4361ee', '#495057', '#c9184a'
];

/**
 * Reconstitue les classements cumulés à chaque journée depuis les résultats.
 *
 * @param {Array} teams - matchesData.division.teams
 * @param {Array} liveStandings - Classements précédents et actuels par équipe
 * @returns {Array<{day:number, positions:Object<string,number>}>}
 */
function computeStandingsHistory(teams, liveStandings) {
    if (!teams?.length) return [];

    const nbDays = teams.reduce(
        (max, team) => Math.max(max, (team.timeline || []).length),
        0
    );
    const cumulative = new Map(teams.map(team => [
        team.id,
        { points: 0, goalsFor: 0, goalsAgainst: 0 }
    ]));
    const history = [];

    for (let day = 0; day < nbDays; day++) {
        let hasPlayedMatch = false;
        teams.forEach(team => {
            const entry = team.timeline?.[day];
            if (!entry || !['W', 'D', 'L'].includes(entry.r)) return;

            hasPlayedMatch = true;
            const totals = cumulative.get(team.id);
            totals.points += entry.r === 'W' ? 3 : entry.r === 'D' ? 1 : 0;
            const goalsFor = entry.i === undefined || entry.i === null ? NaN : Number(entry.i);
            const goalsAgainst = entry.t === undefined || entry.t === null ? NaN : Number(entry.t);
            totals.goalsFor += Number.isFinite(goalsFor)
                ? goalsFor
                : (entry.G?.flatMap(goals => Object.values(goals)).reduce((sum, goals) => sum + goals, 0) || 0)
                    + (entry.M?.length || 0);
            totals.goalsAgainst += Number.isFinite(goalsAgainst)
                ? goalsAgainst
                : (Number(entry.g) || 0) + (Number(entry.m) || 0);
        });

        if (!hasPlayedMatch) continue;

        const ranking = teams
            .map(team => {
                const totals = cumulative.get(team.id);
                return {
                    id: team.id,
                    points: totals.points,
                    goalDifference: totals.goalsFor - totals.goalsAgainst,
                    goalsFor: totals.goalsFor,
                };
            })
            .sort((a, b) => (
                b.points - a.points
                || b.goalDifference - a.goalDifference
                || b.goalsFor - a.goalsFor
            ));

        const positions = {};
        ranking.forEach((team, index) => { positions[team.id] = index + 1; });
        history.push({ day: day + 1, positions });
    }

    if (history.length > 0) {
        const latestSnapshot = history[history.length - 1];
        teams.forEach(team => {
            const rank = Number(team.poolRank);
            if (Number.isInteger(rank) && rank > 0) {
                latestSnapshot.positions[team.id] = rank;
            }
        });
    }

    if (Array.isArray(liveStandings) && history.length > 1) {
        const standingsByTeamNum = new Map(
            liveStandings.map(standing => [String(standing.teamNum), standing])
        );
        const previousSnapshot = history[history.length - 2];
        teams.forEach(team => {
            const rank = Number(
                standingsByTeamNum.get(String(team.teamNum))?.previousRank
            );
            if (Number.isInteger(rank) && rank > 0) {
                previousSnapshot.positions[team.id] = rank;
            }
        });
    }

    return history;
}

/**
 * Dessine la courbe d'évolution du classement dans `container` (SVG pur).
 */
function renderEvolutionChart(container, teams, history) {
    container.innerHTML = '';

    if (!teams.length || !history.length) {
        container.innerHTML =
            '<p class="evolution-empty">Aucun historique de classement disponible pour afficher une courbe.</p>';
        return;
    }

    const nbTeams = teams.length;
    const width = 900;
    const height = 360;
    const margin = { top: 16, right: 16, bottom: 34, left: 34 };
    const plotW = width - margin.left - margin.right;
    const plotH = height - margin.top - margin.bottom;

    const days = history.map(h => h.day);
    const firstDay = days[0];
    const lastDay = days[days.length - 1];
    const xScale = d => margin.left + (plotW * (d - firstDay)) / Math.max(lastDay - firstDay, 1);
    const yScale = pos => margin.top + (plotH * (pos - 1)) / Math.max(nbTeams - 1, 1);

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('class', 'evolution-svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Évolution du classement par journée');

    // --- Grille horizontale + graduation des positions ---
    for (let pos = 1; pos <= nbTeams; pos++) {
        const y = yScale(pos);

        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', margin.left);
        line.setAttribute('x2', width - margin.right);
        line.setAttribute('y1', y);
        line.setAttribute('y2', y);
        line.setAttribute('class', 'evolution-grid');
        svg.appendChild(line);

        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', margin.left - 8);
        label.setAttribute('y', y + 3);
        label.setAttribute('text-anchor', 'end');
        label.setAttribute('class', 'evolution-axis-label');
        label.textContent = pos;
        svg.appendChild(label);
    }

    // --- Graduation des journées ---
    const xTickEvery = Math.max(1, Math.ceil(days.length / 12));
    days.forEach((d, idx) => {
        if (idx % xTickEvery !== 0 && idx !== days.length - 1) return;
        const x = xScale(d);
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', x);
        label.setAttribute('y', height - margin.bottom + 18);
        label.setAttribute('text-anchor', 'middle');
        label.setAttribute('class', 'evolution-axis-label');
        label.textContent = 'J' + d;
        svg.appendChild(label);
    });

    const wrapper = document.createElement('div');
    wrapper.className = 'evolution-chart-wrapper';

    const tooltip = document.createElement('div');
    tooltip.className = 'evolution-tooltip';

    function positionTooltip(evt) {
        const rect = wrapper.getBoundingClientRect();
        const pointerX = evt.clientX - rect.left;
        const pointerY = evt.clientY - rect.top;
        const gap = 14;
        let left = pointerX + gap;
        if (left + tooltip.offsetWidth > rect.width) {
            left = pointerX - tooltip.offsetWidth - gap;
        }
        left = Math.min(Math.max(0, left), Math.max(0, rect.width - tooltip.offsetWidth));

        const top = Math.min(
            Math.max(0, pointerY - 12),
            Math.max(0, rect.height - tooltip.offsetHeight)
        );
        tooltip.style.left = left + 'px';
        tooltip.style.top = top + 'px';
    }

    // --- Une ligne + des points par équipe ---
    teams.forEach((team, i) => {
        const color = EVOLUTION_COLORS[i % EVOLUTION_COLORS.length];
        const points = history
            .filter(h => h.positions[team.id] !== undefined)
            .map(h => `${xScale(h.day)},${yScale(h.positions[team.id])}`)
            .join(' ');

        const polyline = document.createElementNS(svgNS, 'polyline');
        polyline.setAttribute('points', points);
        polyline.setAttribute('class', 'evolution-line');
        polyline.setAttribute('data-team', team.id);
        polyline.style.stroke = color;
        svg.appendChild(polyline);

        history.forEach(h => {
            if (h.positions[team.id] === undefined) return;
            const circle = document.createElementNS(svgNS, 'circle');
            circle.setAttribute('cx', xScale(h.day));
            circle.setAttribute('cy', yScale(h.positions[team.id]));
            circle.setAttribute('r', 3);
            circle.setAttribute('class', 'evolution-dot');
            circle.setAttribute('data-team', team.id);
            circle.style.fill = color;
            circle.addEventListener('mouseenter', (evt) => {
                tooltip.innerHTML =
                    `<strong>${team.name}</strong><br>Journée ${h.day} — position #${h.positions[team.id]}`;
                tooltip.classList.add('visible');
                positionTooltip(evt);
            });
            circle.addEventListener('mousemove', positionTooltip);
            circle.addEventListener('mouseleave', () => tooltip.classList.remove('visible'));
            svg.appendChild(circle);
        });
    });

    wrapper.appendChild(svg);
    wrapper.appendChild(tooltip);
    container.appendChild(wrapper);

    // --- Légende interactive : survol = aperçu, clic = verrouille la sélection ---
    const legend = document.createElement('div');
    legend.className = 'evolution-legend';

    let activeTeamId = null; // équipe verrouillée par clic (null = aucune)

    function applyHighlight(teamId) {
        if (teamId) {
            highlightEvolutionTeam(svg, teamId);
        } else {
            resetEvolutionHighlight(svg);
        }
    }

    teams
        .map((team, i) => ({
            team,
            color: EVOLUTION_COLORS[i % EVOLUTION_COLORS.length],
            pos: [...history].reverse().find(h => h.positions[team.id] !== undefined)?.positions[team.id],
        }))
        .sort((a, b) => (a.pos ?? Infinity) - (b.pos ?? Infinity))
        .forEach(({ team, color, pos }) => {
            const chip = document.createElement('div');
            chip.className = 'evolution-chip';
            chip.innerHTML =
                `<span class="evolution-dot-legend" style="background:${color}"></span>` +
                `<span class="evolution-chip-name">${team.name}</span>` +
                `<span class="evolution-chip-pos">${pos === undefined ? '—' : `#${pos}`}</span>`;

            // Aperçu au survol : ne prend effet que si aucune équipe n'est verrouillée
            chip.addEventListener('mouseenter', () => {
                if (!activeTeamId) applyHighlight(team.id);
            });
            chip.addEventListener('mouseleave', () => {
                applyHighlight(activeTeamId);
            });

            // Clic : verrouille (ou déverrouille si on reclique sur la même équipe)
            chip.addEventListener('click', () => {
                activeTeamId = String(activeTeamId) === String(team.id) ? null : team.id;
                legend.querySelectorAll('.evolution-chip').forEach(c => c.classList.remove('active'));
                if (activeTeamId) chip.classList.add('active');
                applyHighlight(activeTeamId);
            });

            legend.appendChild(chip);
        });

    container.appendChild(legend);
}

function highlightEvolutionTeam(svg, teamId) {
    const targetId = String(teamId);
    svg.querySelectorAll('.evolution-line, .evolution-dot').forEach(el => {
        const match = el.getAttribute('data-team') === targetId;
        el.style.opacity = match ? '1' : '0.12';
        if (el.classList.contains('evolution-line')) {
            el.style.strokeWidth = match ? '3' : '1.5';
        }
    });
}

function resetEvolutionHighlight(svg) {
    svg.querySelectorAll('.evolution-line, .evolution-dot').forEach(el => {
        el.style.opacity = '1';
        if (el.classList.contains('evolution-line')) el.style.strokeWidth = '2';
    });
}

/**
 * Construit l'ensemble de l'onglet "Évolution" : une section par division
 */
function renderEvolutionTab() {

    // Une entrée par division
    const byDivision = new Map();

    matches.forEach((et, idx) => byDivision.set(idx, et));

    [...byDivision.entries()]
        .sort((a, b) => a[0] - b[0])
        .forEach(([divNum, et], idx) => {
            const divisionName = et.division && et.division.name && et.division.name !== 'undefined'
                ? et.division.name
                : `Division ${divNum}`;

            const section = document.createElement('div');
            section.className = 'evolution-section';

            const heading = document.createElement('h3');
            heading.className = 'evolution-section-title';
            heading.textContent = divisionName;
            section.appendChild(heading);

            const chartContainer = document.createElement('div');
            section.appendChild(chartContainer);

            const rootIdx = document.getElementById('evolutionContent' + (idx + 1));
            if (!rootIdx) return;
            rootIdx.innerHTML = '';
            rootIdx.appendChild(section);

            if (et.division && et.division.teams) {
                const history = computeStandingsHistory(
                    et.division.teams,
                    et.liveStandings
                );
                renderEvolutionChart(chartContainer, et.division.teams, history);
            }
        });
}

// Recalculer à chaque ouverture de l'onglet (les données peuvent avoir
// changé entre-temps si l'utilisateur a chargé une autre division/ligue)
document.addEventListener('DOMContentLoaded', () => {
    const statsButton = document.querySelector('.tab-button[data-tab="stats"]');
    if (statsButton) {
        statsButton.addEventListener('click', renderEvolutionTab);
    }
});
