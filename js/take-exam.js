
import { supabase } from "./supabase-config.js";
import { getCurrentProfile } from "./auth.js";

const $ = id => document.getElementById(id);

const params = new URLSearchParams(window.location.search);
const examId = params.get("exam");
const attemptId = params.get("attempt");

let currentIntern = null;
let currentExam = null;
let currentAttempt = null;
let questions = [];
let savedAnswers = {};
let timerInterval = null;
let saveTimers = {};
let isSubmitted = false;

document.addEventListener("DOMContentLoaded", initializeExam);

async function initializeExam() {
    try {
        if (!examId || !attemptId) {
            throw new Error("Exam link is invalid. Please open your exam from My Exams.");
        }

        currentIntern = await getCurrentProfile();

        if (!currentIntern || currentIntern.role !== "intern") {
            window.location.href = "../index.html";
            return;
        }

        await loadExam();
        await loadAttempt();
        await loadQuestions();
        await loadSavedAnswers();

        renderQuestions();
        startTimer();

        $("submitExamButton")?.addEventListener("click", confirmSubmit);
        $("bottomSubmitButton")?.addEventListener("click", confirmSubmit);

    } catch (error) {
        console.error("Take exam error:", error);
        showMessage(error.message || "Unable to open exam.", "danger");
        $("questionContainer").innerHTML = `
            <div class="alert alert-danger">
                Unable to load this examination. Return to My Exams and try again.
            </div>`;
    }
}

async function loadExam() {
    const { data, error } = await supabase
        .from("exams")
        .select(`
            id,title,description,duration_minutes,total_marks,
            start_time,end_time,status
        `)
        .eq("id", examId)
        .eq("status", "published")
        .single();

    if (error) throw error;
    if (!data) throw new Error("Exam not found or not published.");

    currentExam = data;

    $("examTitle").textContent = data.title || "Examination";
    $("examDescription").textContent = data.description || "";
}

async function loadAttempt() {
    const { data, error } = await supabase
        .from("exam_attempts")
        .select(`
            id,exam_id,intern_id,started_at,submitted_at,
            status,total_marks,obtained_marks
        `)
        .eq("id", attemptId)
        .eq("exam_id", examId)
        .eq("intern_id", currentIntern.id)
        .single();

    if (error) throw error;
    if (!data) throw new Error("Exam attempt not found.");

    currentAttempt = data;

    if (data.submitted_at ||
        ["submitted", "completed", "evaluated"].includes(
            String(data.status || "").toLowerCase()
        )) {
        isSubmitted = true;
        throw new Error("This examination has already been submitted.");
    }

    if (!data.started_at) {
        throw new Error("Exam start time is missing.");
    }

    const expiry = new Date(data.started_at).getTime() +
        Number(currentExam.duration_minutes || 0) * 60000;

    if (Date.now() >= expiry) {
        await submitExam(true);
        throw new Error("Your examination time has expired.");
    }
}

async function loadQuestions() {
    const { data, error } = await supabase
        .from("exam_questions")
        .select(`
            id,exam_id,question_text,question_type,options,
            marks,programming_language,starter_code,display_order
        `)
        .eq("exam_id", examId)
        .eq("is_active", true)
        .order("display_order", { ascending: true });

    if (error) throw error;

    questions = data || [];

    if (!questions.length) {
        throw new Error("No active questions are available for this exam.");
    }

    $("questionCount").textContent = questions.length;
}

async function loadSavedAnswers() {
    const { data, error } = await supabase
        .from("exam_answers")
        .select("question_id,answer")
        .eq("attempt_id", attemptId);

    if (error) throw error;

    (data || []).forEach(item => {
        savedAnswers[item.question_id] = item.answer ?? "";
    });
}

function renderQuestions() {
    const container = $("questionContainer");

    container.innerHTML = questions.map((question, index) => {
        const type = String(question.question_type || "mcq").toLowerCase();
        const marks = Number(question.marks || 0);

        let answerHTML = "";

        if (type === "mcq") {
            answerHTML = renderMCQ(question);
        } else if (type === "coding") {
            answerHTML = renderCoding(question);
        } else {
            answerHTML = `
                <textarea class="form-control"
                    rows="4"
                    data-answer="${escapeHTML(question.id)}"
                    placeholder="Enter your answer...">${escapeHTML(savedAnswers[question.id] || "")}</textarea>`;
        }

        return `
            <div class="question-card">
                <div class="d-flex justify-content-between gap-2 mb-3">
                    <span class="question-number">Question ${index + 1}</span>
                    <span class="badge bg-primary">${marks} Marks</span>
                </div>

                <h5 class="fw-semibold mb-3">
                    ${escapeHTML(question.question_text || "Question")}
                </h5>

                ${answerHTML}

                <small class="text-muted d-block mt-3" id="saveStatus-${escapeHTML(question.id)}">
                    ${savedAnswers[question.id] ? "Previously saved" : "Not answered"}
                </small>
            </div>`;
    }).join("");

    container.addEventListener("change", handleAnswerChange);
    container.addEventListener("input", handleAnswerInput);
}

function renderMCQ(question) {
    let options = question.options || [];

    if (typeof options === "string") {
        try {
            options = JSON.parse(options);
        } catch {
            options = [];
        }
    }

    if (!Array.isArray(options)) {
        options = Object.entries(options).map(([key, value]) => ({
            label: key,
            text: value
        }));
    }

    if (!options.length) {
        return `<div class="alert alert-warning">Options are not configured for this question.</div>`;
    }

    const selected = String(savedAnswers[question.id] ?? "");

    return options.map((option, index) => {
        const label = typeof option === "string"
            ? String.fromCharCode(65 + index)
            : (option.label || option.key || String.fromCharCode(65 + index));

        const text = typeof option === "string"
            ? option
            : (option.text ?? option.value ?? option.option ?? "");

        const value = String(label);

        return `
            <label class="option-item">
                <input type="radio"
                    name="question-${escapeHTML(question.id)}"
                    value="${escapeHTML(value)}"
                    data-question-id="${escapeHTML(question.id)}"
                    ${selected === value ? "checked" : ""}>
                <strong>${escapeHTML(value)}.</strong>
                ${escapeHTML(text)}
            </label>`;
    }).join("");
}

function renderCoding(question) {
    const existing = savedAnswers[question.id] || question.starter_code || "";

    return `
        <div class="mb-2">
            <span class="badge bg-secondary">
                ${escapeHTML(question.programming_language || "Code")}
            </span>
        </div>

        <textarea
            class="form-control coding-answer"
            data-answer="${escapeHTML(question.id)}"
            placeholder="Write your code here...">${escapeHTML(existing)}</textarea>`;
}

function handleAnswerChange(event) {
    const target = event.target;

    if (target.matches('input[type="radio"][data-question-id]')) {
        saveAnswer(target.dataset.questionId, target.value);
    }
}

function handleAnswerInput(event) {
    const target = event.target;

    if (!target.matches("textarea[data-answer]")) return;

    const questionId = target.dataset.answer;

    clearTimeout(saveTimers[questionId]);

    saveTimers[questionId] = setTimeout(() => {
        saveAnswer(questionId, target.value);
    }, 700);
}

async function saveAnswer(questionId, answer) {
    if (isSubmitted) return;

    savedAnswers[questionId] = answer;

    const statusElement = $(`saveStatus-${questionId}`);
    if (statusElement) statusElement.textContent = "Saving...";

    try {
        const { error } = await supabase
            .from("exam_answers")
            .upsert({
                attempt_id: attemptId,
                question_id: questionId,
                answer: String(answer)
            }, {
                onConflict: "attempt_id,question_id"
            });

        if (error) throw error;

        if (statusElement) {
            statusElement.textContent = "Saved successfully";
            statusElement.classList.add("text-success");
        }

    } catch (error) {
        console.error("Save answer:", error);

        if (statusElement) {
            statusElement.textContent = "Save failed. Please try again.";
            statusElement.classList.add("text-danger");
        }

        showMessage("An answer could not be saved. Check your internet connection.", "danger");
    }
}

function startTimer() {
    const duration = Number(currentExam.duration_minutes || 0);

    if (duration <= 0) {
        throw new Error("Invalid exam duration.");
    }

    const startedAt = new Date(currentAttempt.started_at).getTime();
    const expiry = startedAt + duration * 60000;

    updateTimer(expiry);

    timerInterval = setInterval(() => {
        updateTimer(expiry);
    }, 1000);
}

function updateTimer(expiry) {
    const remaining = Math.max(0, expiry - Date.now());

    const totalSeconds = Math.floor(remaining / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;

    $("examTimer").textContent =
        `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

    if (remaining <= 60000) {
        $("examTimer").style.color = "#dc2626";
    }

    if (remaining <= 0) {
        clearInterval(timerInterval);
        showMessage("Time is over. Your examination is being submitted.", "warning");
        submitExam(true);
    }
}

async function confirmSubmit() {
    if (isSubmitted) return;

    const confirmed = window.confirm(
        "Are you sure you want to submit your examination? You cannot change answers after submission."
    );

    if (!confirmed) return;

    await submitExam(false);
}

async function submitExam(autoSubmit = false) {
    if (isSubmitted) return;

    // Wait for pending autosaves to finish.
    Object.values(saveTimers).forEach(clearTimeout);

    const textareas = document.querySelectorAll("textarea[data-answer]");
    for (const textarea of textareas) {
        await saveAnswer(textarea.dataset.answer, textarea.value);
    }

    const radios = document.querySelectorAll('input[type="radio"][data-question-id]:checked');
    for (const radio of radios) {
        await saveAnswer(radio.dataset.questionId, radio.value);
    }

    const submitButtons = [
        $("submitExamButton"),
        $("bottomSubmitButton")
    ];

    submitButtons.forEach(button => {
        if (button) {
            button.disabled = true;
            button.innerHTML = "Submitting...";
        }
    });

    try {
        const { error } = await supabase
            .from("exam_attempts")
            .update({
                submitted_at: new Date().toISOString(),
                status: "submitted"
            })
            .eq("id", attemptId)
            .eq("intern_id", currentIntern.id)
            .is("submitted_at", null);

        if (error) throw error;

        isSubmitted = true;
        clearInterval(timerInterval);

        showMessage(
            autoSubmit
                ? "Time expired. Your examination has been submitted."
                : "Your examination has been submitted successfully.",
            "success"
        );

        $("questionContainer").innerHTML = `
            <div class="text-center py-5">
                <i class="bi bi-check-circle-fill text-success" style="font-size:55px"></i>
                <h3 class="fw-bold mt-3">Exam Submitted</h3>
                <p class="text-muted">Your answers have been submitted for evaluation.</p>
                <a href="./exams.html" class="btn btn-primary mt-2">
                    Back to My Exams
                </a>
            </div>`;

        $("submitExamButton")?.classList.add("d-none");
        $("bottomSubmitButton")?.classList.add("d-none");

    } catch (error) {
        console.error("Submit exam:", error);
        showMessage(
            error.message || "Unable to submit exam. Please contact your trainer.",
            "danger"
        );

        submitButtons.forEach(button => {
            if (button) {
                button.disabled = false;
                button.textContent = "Submit Exam";
            }
        });
    }
}

function showMessage(message, type = "info") {
    const element = $("pageMessage");
    if (!element) return;

    element.className = `alert alert-${type}`;
    element.textContent = message;
    element.classList.remove("d-none");
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

window.addEventListener("beforeunload", event => {
    if (!isSubmitted && currentAttempt) {
        event.preventDefault();
        event.returnValue = "";
    }
});
