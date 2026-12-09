// Nihongo Lab -- shared answer flow (after an answer: feedback, retype after a miss, wait for Next, requeue).
// Moved from app.js (main-app round 2A) without behaviour change; the class tab uses it today, the
// Verbs / Adjectives / Nouns tabs join in round 2B. app.js runs inside a closure, so it hands its state,
// UI map and helpers over once with StudyFlow.init(deps):
//   state, ui        AppState and UI from app.js
//   loadNext()       show the next card (or finish)
//   flash(el, color), clearFlash(el)
//   ms(n)            a delay in ms (scaled down with ?testfast=1)
'use strict';
(function () {
    let D = null;

    function init(deps) {
        D = deps;
        // Retype: Next → is usable only once something is typed
        D.ui.answerInput.addEventListener('input', () => {
            const AppState = D.state, UI = D.ui;
            if (AppState.retypeQ && !AppState.retypeQ.choices) UI.submitBtn.disabled = UI.answerInput.value.trim() === '';
        });
    }

    // Missed: the card comes back a few cards later
    function requeueMissed() {
        const AppState = D.state, UI = D.ui;
        const q = AppState.studyQueue.shift();
        q.step = 1;
        const initialDelay = parseInt(UI.srsInitialDelay?.value, 10) || 4;
        AppState.studyQueue.splice(Math.min(initialDelay, AppState.studyQueue.length), 0, q);
    }

    // After a miss (or Reveal): the feedback stays, and the correct answer has to be typed -- graded by the
    // same rules as the first try (grade(q, answer) -> {correct}) -- or, for buttons, the correct button
    // chosen. Skip (click / tap only) bypasses.
    function startRetype(question, grade) {
        const AppState = D.state, UI = D.ui;
        AppState.retypeQ = question;
        AppState.retypeGrade = grade;
        AppState.isGrading = false;
        const typed = !question.choices;
        UI.revealBtn.classList.add('hidden');
        UI.skipBtn.classList.remove('hidden');
        UI.skipBtn.tabIndex = -1;            // no keyboard route to Skip here: click / tap only
        UI.skipBtn.title = 'Move on without retyping (the card still comes back later)';
        if (typed) {
            UI.answerInput.classList.remove('hidden');
            UI.answerInput.readOnly = false;
            UI.answerInput.value = '';
            AppState.retypePlaceholder = UI.answerInput.placeholder;
            UI.answerInput.placeholder = 'Type the correct answer…';
            UI.submitBtn.textContent = 'Next →';
            UI.submitBtn.classList.remove('hidden');
            UI.submitBtn.disabled = true;     // greyed out until something is typed
            if (UI.kb1NoneBtn) UI.kb1NoneBtn.classList.toggle('hidden', !question.allowNone);
            UI.answerInput.focus();
        } else {
            if (UI.choiceBtnsContainer) UI.choiceBtnsContainer.classList.remove('answered');
            if (UI.kb1NoneBtn) UI.kb1NoneBtn.classList.add('hidden');
            document.activeElement && document.activeElement.blur && document.activeElement.blur();
        }
    }

    function checkRetype(answer) {
        const AppState = D.state, UI = D.ui;
        const q = AppState.retypeQ;
        const grade = AppState.retypeGrade;
        const typed = !q.choices;
        if (typed && String(answer || '').trim() === '' && !grade(q, '').correct) return;   // empty Enter: nothing
        const ok = grade(q, answer).correct;
        const target = typed ? UI.answerInput : UI.choiceBtnsContainer;
        if (!ok) {
            D.flash(target, 'var(--error-color)');
            if (typed) { UI.answerInput.value = ''; UI.submitBtn.disabled = true; UI.answerInput.focus(); }
            return;
        }
        D.flash(target, 'var(--success-color)');
        AppState.isGrading = true;
        endRetype();
        requeueMissed();
        setTimeout(() => { AppState.isGrading = false; D.loadNext(); }, D.ms(300));
    }

    function skipRetype() {
        const AppState = D.state, UI = D.ui;
        if (!AppState.retypeQ || AppState.isGrading) return;
        endRetype();
        requeueMissed();
        if (UI.choiceBtnsContainer) D.clearFlash(UI.choiceBtnsContainer);
        D.clearFlash(UI.answerInput);
        D.loadNext();
    }

    function endRetype() {
        const AppState = D.state, UI = D.ui;
        if (!AppState.retypeQ) return;
        AppState.retypeQ = null;
        AppState.retypeGrade = null;
        UI.skipBtn.removeAttribute('tabindex');
        UI.skipBtn.title = 'Skip this card without marking it correct or incorrect';
        if (AppState.retypePlaceholder != null) UI.answerInput.placeholder = AppState.retypePlaceholder;
        AppState.retypePlaceholder = null;
        UI.submitBtn.textContent = 'Submit';
        UI.submitBtn.disabled = false;
    }

    function waitForNext(continuation) {
        const AppState = D.state, UI = D.ui;
        AppState.pendingNext = continuation;
        AppState.isGrading = false;
        UI.submitBtn.textContent = 'Next →';
        UI.submitBtn.classList.remove('hidden');
        UI.skipBtn.classList.add('hidden');
        UI.revealBtn.classList.add('hidden');
        if (UI.kb1NoneBtn) UI.kb1NoneBtn.classList.add('hidden');
        UI.answerInput.readOnly = true;
        if (UI.choiceBtnsContainer) UI.choiceBtnsContainer.classList.add('answered');
        UI.submitBtn.focus();
    }

    function clearPendingNext() {
        const AppState = D.state, UI = D.ui;
        endRetype();
        AppState.pendingNext = null;
        UI.submitBtn.textContent = 'Submit';
        UI.skipBtn.classList.remove('hidden');
        UI.answerInput.readOnly = false;
        if (UI.choiceBtnsContainer) UI.choiceBtnsContainer.classList.remove('answered');
    }

    function runPendingNext() {
        const AppState = D.state, UI = D.ui;
        const next = AppState.pendingNext;
        clearPendingNext();
        if (UI.choiceBtnsContainer) D.clearFlash(UI.choiceBtnsContainer);
        D.clearFlash(UI.answerInput);
        if (next) next();
    }

    // The tail of every graded answer (feedback already shown by the caller):
    // a miss -> retype (opts.retype) or wait for Next, then the card comes back a few cards later;
    // right -> wait for Next, then done -- or, right after an earlier miss, one more check later.
    function afterAnswer(question, correct, opts) {
        const AppState = D.state, UI = D.ui;
        if (!correct && opts.retype) { startRetype(question, opts.grade); return; }
        waitForNext(() => {
            if (!correct) { requeueMissed(); D.loadNext(); return; }
            const q = AppState.studyQueue.shift();
            if (q.step === 1) {              // answered right after an earlier miss: one more check later
                q.step = 2;
                const finalDelay = parseInt(UI.srsFinalDelay?.value, 10) || 10;
                AppState.studyQueue.splice(Math.min(finalDelay, AppState.studyQueue.length), 0, q);
            } else {
                AppState.completedCount++;
            }
            D.loadNext();
        });
    }

    window.StudyFlow = { init, afterAnswer, requeueMissed, startRetype, checkRetype, skipRetype, endRetype,
        waitForNext, clearPendingNext, runPendingNext };
})();
