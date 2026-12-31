
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

const $ = (id) => document.getElementById(id);

let currentAdmin = null;
let allExams = [];
let allInterns = [];
let allQuestions = [];
let allAssignments = [];

let examModal;
let questionModal;
let assignmentModal;

document.addEventListener("DOMContentLoaded", init);

/* =====================================
   INITIALIZATION
===================================== */

async function init() {
    try {
        examModal = bootstrap.Modal.getOrCreateInstance($("examModal"));
        questionModal = bootstrap.Modal.getOrCreateInstance($("questionModal"));
        assignmentModal = bootstrap.Modal.getOrCreateInstance($("assignmentModal"));

        currentAdmin = await getCurrentProfile();

        if (!currentAdmin || currentAdmin.role !== "admin") {
            window.location.replace("../login.html");
            return;
        }

        bindEvents();
        await loadPageData();

    } catch (error) {
        console.error("Exam module initialization error:", {
            message: error.message,
            details: error.details,
            hint: error.hint,
            code: error.code
        });

        showMessage(error.message || "Unable to load exam module.", "danger");
    }
}

/* =====================================
   EVENTS
===================================== */

function bindEvents() {

    $("logoutButton")?.addEventListener("click", async () => {
        try {
            await logout();
        } catch (error) {
            showMessage(error.message, "danger");
        }
    });

    $("menuToggle")?.addEventListener("click", () => {
        $("sidebar")?.classList.toggle("active");
    });

    $("refreshExamsButton")?.addEventListener("click", loadPageData);

    $("refreshQuestionsButton")?.addEventListener("click", loadQuestions);

    $("examSearch")?.addEventListener("input", renderExams);
    $("examStatusFilter")?.addEventListener("change", renderExams);
    $("examTypeFilter")?.addEventListener("change", renderExams);

    $("examForm")?.addEventListener("submit", createExam);
    $("questionForm")?.addEventListener("submit", createQuestion);

    $("examAssignMode")?.addEventListener("change", () => {
        const selected = $("examAssignMode").value === "selected";

        $("internSelectionWrapper")?.classList.toggle("d-none", !selected);
    });

    $("questionExamFilter")?.addEventListener("change", loadQuestions);

    $("openQuestionButton")?.addEventListener("click", () => {

        if (!allExams.length) {
            showMessage("Please create an exam before adding questions.", "warning");
            return;
        }

        populateQuestionExamSelect();

        $("questionForm").reset();

        toggleQuestionFields();

        questionModal.show();
    });

    $("questionType")?.addEventListener("change", toggleQuestionFields);

    $("examTableBody")?.addEventListener("click", handleExamAction);
}

/* =====================================
   MESSAGE
===================================== */

function showMessage(message, type = "success") {

    const box = $("examMessage");

    if (!box) return;

    box.className = `alert alert-${type}`;
    box.textContent = message;
    box.classList.remove("d-none");

    window.clearTimeout(showMessage.timer);

    showMessage.timer = window.setTimeout(() => {
        box.classList.add("d-none");
    }, 5000);
}

function setButtonLoading(button, loading, loadingText = "Please wait...") {

    if (!button) return;

    if (loading) {
        button.dataset.originalText = button.innerHTML;
        button.disabled = true;
        button.textContent = loadingText;
    } else {
        button.disabled = false;
        button.innerHTML = button.dataset.originalText || "Save";
    }
}

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function formatDate(value) {

    if (!value) return "Not scheduled";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Not scheduled";
    }

    return date.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

/* =====================================
   LOAD PAGE DATA
===================================== */

async function loadPageData() {

    await Promise.all([
        loadInterns(),
        loadExams(),
        loadAssignments()
    ]);

    renderExams();
    renderStats();
    populateExamFilters();
}

/* =====================================
   LOAD INTERNS
===================================== */

async function loadInterns() {

    const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, login_id")
        .eq("role", "intern")
        .eq("is_active", true)
        .order("full_name", { ascending: true });

    if (error) throw error;

    allInterns = data || [];

    const select = $("examInterns");

    if (!select) return;

    select.innerHTML = "";

    if (!allInterns.length) {
        select.innerHTML = `<option disabled>No active interns found</option>`;
        return;
    }

    allInterns.forEach((intern) => {

        const option = document.createElement("option");

        option.value = intern.id;

        option.textContent =
            `${intern.full_name || "Intern"} (${intern.login_id || "No Login ID"})`;

        select.appendChild(option);
    });
}

/* =====================================
   LOAD EXAMS
===================================== */

async function loadExams() {

    const { data, error } = await supabase
        .from("exams")
        .select(`
            id,
            title,
            description,
            exam_type,
            duration_minutes,
            total_marks,
            negative_marks,
            random_questions,
            coding_enabled,
            allowed_languages,
            start_time,
            end_time,
            status,
            created_by,
            created_at,
            updated_at
        `)
        .order("created_at", { ascending: false });

    if (error) throw error;

    allExams = data || [];

    const { data: questions, error: questionError } = await supabase
        .from("exam_questions")
        .select("id, exam_id, marks, question_type");

    if (questionError) throw questionError;

    allQuestions = questions || [];

    const questionCountByExam = {};

    allQuestions.forEach((question) => {

        questionCountByExam[question.exam_id] =
            (questionCountByExam[question.exam_id] || 0) + 1;
    });

    allExams = allExams.map((exam) => ({
        ...exam,
        question_count: questionCountByExam[exam.id] || 0
    }));
}

/* =====================================
   LOAD ASSIGNMENTS
===================================== */

async function loadAssignments() {

    const { data, error } = await supabase
        .from("exam_assignments")
        .select("id, exam_id, intern_id, assigned_at, status");

    if (error) throw error;

    allAssignments = data || [];
}

/* =====================================
   STATS
===================================== */

function renderStats() {

    if ($("totalExams")) {
        $("totalExams").textContent = allExams.length;
    }

    if ($("publishedExams")) {
        $("publishedExams").textContent =
            allExams.filter((exam) => exam.status === "published").length;
    }

    if ($("totalQuestions")) {
        $("totalQuestions").textContent = allQuestions.length;
    }

    if ($("totalAssignments")) {
        $("totalAssignments").textContent = allAssignments.length;
    }
}

/* =====================================
   RENDER EXAMS
===================================== */

function renderExams() {

    const tbody = $("examTableBody");

    if (!tbody) return;

    const search = ($("examSearch")?.value || "").trim().toLowerCase();
    const status = $("examStatusFilter")?.value || "";
    const type = $("examTypeFilter")?.value || "";

    const filtered = allExams.filter((exam) => {

        const matchesSearch =
            (exam.title || "").toLowerCase().includes(search);

        const matchesStatus =
            !status || exam.status === status;

        const matchesType =
            !type || exam.exam_type === type;

        return matchesSearch && matchesStatus && matchesType;
    });

    if (!filtered.length) {

        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center py-4 text-muted">
                    No examinations found.
                </td>
            </tr>`;

        return;
    }

    tbody.innerHTML = filtered.map((exam) => {

        const assignmentCount =
            allAssignments.filter((item) => item.exam_id === exam.id).length;

        const statusClass =
            exam.status === "published" ? "status-published" :
            exam.status === "unpublished" ? "status-unpublished" :
            "status-draft";

        return `
            <tr>

                <td>
                    <div class="fw-semibold">
                        ${escapeHTML(exam.title)}
                    </div>

                    <small class="text-muted">
                        ${formatDate(exam.start_time)}
                    </small>
                </td>

                <td>
                    <span class="exam-type-badge">
                        ${escapeHTML(String(exam.exam_type || "").toUpperCase())}
                    </span>
                </td>

                <td>${Number(exam.duration_minutes || 0)} min</td>

                <td>${Number(exam.total_marks || 0)}</td>

                <td>${exam.question_count || 0}</td>

                <td>
                    <span class="exam-status ${statusClass}">
                        ${escapeHTML(exam.status || "draft")}
                    </span>
                </td>

                <td>
                    <div class="d-flex gap-1">

                        <button
                            class="btn btn-outline-primary btn-sm exam-action-btn"
                            title="View Assignments"
                            data-action="assignments"
                            data-id="${exam.id}">

                            <i class="bi bi-people"></i>
                        </button>

                        <button
                            class="btn btn-outline-success btn-sm exam-action-btn"
                            title="${exam.status === "published" ? "Unpublish" : "Publish"}"
                            data-action="toggle"
                            data-id="${exam.id}">

                            <i class="bi ${exam.status === "published" ? "bi-eye-slash" : "bi-cloud-check"}"></i>
                        </button>

                        <button
                            class="btn btn-outline-secondary btn-sm exam-action-btn"
                            title="Manage Questions"
                            data-action="questions"
                            data-id="${exam.id}">

                            <i class="bi bi-question-circle"></i>
                        </button>

                    </div>

                    <small class="text-muted d-block mt-1">
                        ${assignmentCount} assigned
                    </small>
                </td>

            </tr>`;

    }).join("");
}

/* =====================================
   EXAM FILTER DROPDOWNS
===================================== */

function populateExamFilters() {

    const filter = $("questionExamFilter");
    const questionExam = $("questionExam");

    if (!filter || !questionExam) return;

    const currentFilterValue = filter.value;

    filter.innerHTML =
        `<option value="">Select an exam to view its questions</option>`;

    questionExam.innerHTML =
        `<option value="">Select exam</option>`;

    allExams.forEach((exam) => {

        const label =
            `${exam.title} (${String(exam.exam_type).toUpperCase()})`;

        filter.add(new Option(label, exam.id));

        questionExam.add(new Option(label, exam.id));
    });

    if (allExams.some((exam) => exam.id === currentFilterValue)) {
        filter.value = currentFilterValue;
    }
}

function populateQuestionExamSelect() {

    const select = $("questionExam");

    if (!select) return;

    select.innerHTML = `<option value="">Select exam</option>`;

    allExams.forEach((exam) => {
        select.add(new Option(exam.title, exam.id));
    });

    const selectedFilter = $("questionExamFilter")?.value;

    if (selectedFilter) {
        select.value = selectedFilter;
    }
}

/* =====================================
   CREATE EXAM
===================================== */

async function createExam(event) {

    event.preventDefault();

    const button = $("saveExamButton");

    const title = $("examTitle").value.trim();
    const examType = $("examType").value;

    const duration = Number($("examDuration").value);
    const totalMarks = Number($("examTotalMarks").value);

    const negativeMarks =
        Number($("examNegativeMarking").value || 0);

    const startsAt = $("examStartsAt").value;
    const endsAt = $("examEndsAt").value;

    if (!title) {
        showMessage("Please enter an exam title.", "warning");
        return;
    }

    if (!["mcq", "coding", "mixed"].includes(examType)) {
        showMessage("Please select a valid exam type.", "warning");
        return;
    }

    if (duration <= 0 || totalMarks <= 0 || negativeMarks < 0) {
        showMessage("Please enter valid duration and marks.", "warning");
        return;
    }

    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
        showMessage("End date must be later than start date.", "warning");
        return;
    }

    const assignMode = $("examAssignMode").value;

    let selectedInternIds = [];

    if (assignMode === "all") {

        selectedInternIds = allInterns.map((intern) => intern.id);

    } else {

        selectedInternIds = Array.from(
            $("examInterns").selectedOptions
        ).map((option) => option.value);
    }

    if (!selectedInternIds.length) {
        showMessage("Please select at least one active intern.", "warning");
        return;
    }

    setButtonLoading(button, true, "Creating...");

    try {

        const examPayload = {

            title,

            description:
                $("examDescription").value.trim() || null,

            exam_type: examType,

            status: "draft",

            duration_minutes: duration,

            total_marks: totalMarks,

            negative_marks: negativeMarks,

            random_questions:
                $("examRandomQuestions").checked,

            coding_enabled:
                examType === "coding" || examType === "mixed",

            start_time:
                startsAt ? new Date(startsAt).toISOString() : null,

            end_time:
                endsAt ? new Date(endsAt).toISOString() : null,

            created_by: currentAdmin.id
        };

        const { data: exam, error: examError } = await supabase
            .from("exams")
            .insert(examPayload)
            .select()
            .single();

        if (examError) throw examError;

        const assignmentRows = selectedInternIds.map((internId) => ({
            exam_id: exam.id,
            intern_id: internId,
            status: "assigned"
        }));

        const { error: assignmentError } = await supabase
            .from("exam_assignments")
            .insert(assignmentRows);

        if (assignmentError) {

            await supabase
                .from("exams")
                .delete()
                .eq("id", exam.id);

            throw assignmentError;
        }

        $("examForm").reset();

        $("examDuration").value = 30;
        $("examTotalMarks").value = 50;
        $("examNegativeMarking").value = 0;

        $("internSelectionWrapper")?.classList.add("d-none");

        examModal.hide();

        await loadPageData();

        showMessage(
            "Exam created and assigned successfully. It is currently in Draft status."
        );

    } catch (error) {

        console.error("Create exam error:", {
            message: error.message,
            details: error.details,
            hint: error.hint,
            code: error.code
        });

        showMessage(error.message || "Unable to create exam.", "danger");

    } finally {

        setButtonLoading(button, false);
    }
}

/* =====================================
   EXAM ACTIONS
===================================== */

async function handleExamAction(event) {

    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const examId = button.dataset.id;
    const action = button.dataset.action;

    const exam = allExams.find((item) => item.id === examId);

    if (!exam) return;

    if (action === "toggle") {
        await toggleExamStatus(exam);
    }

    if (action === "assignments") {
        await showAssignments(exam);
    }

    if (action === "questions") {

        $("questionExamFilter").value = exam.id;

        await loadQuestions();

        $("questionExam").value = exam.id;

        questionModal.show();
    }
}

/* =====================================
   PUBLISH / UNPUBLISH EXAM
===================================== */

async function toggleExamStatus(exam) {

    const nextStatus =
        exam.status === "published" ? "unpublished" : "published";

    const questionCount = allQuestions.filter(
        (question) => question.exam_id === exam.id
    ).length;

    if (nextStatus === "published" && questionCount === 0) {

        showMessage(
            "Add at least one question before publishing this exam.",
            "warning"
        );

        return;
    }

    const confirmed = window.confirm(
        nextStatus === "published"
            ? "Publish this exam? Assigned interns will be able to see it according to its schedule."
            : "Unpublish this exam?"
    );

    if (!confirmed) return;

    try {

        const { error } = await supabase
            .from("exams")
            .update({ status: nextStatus })
            .eq("id", exam.id);

        if (error) throw error;

        await loadPageData();

        showMessage(`Exam ${nextStatus} successfully.`);

    } catch (error) {

        console.error("Exam status update error:", error);

        showMessage(error.message || "Unable to update exam status.", "danger");
    }
}

/* =====================================
   SHOW ASSIGNMENTS
===================================== */

async function showAssignments(exam) {

    $("assignmentExamTitle").textContent = exam.title;

    $("assignmentTableBody").innerHTML = `
        <tr>
            <td colspan="3" class="text-center text-muted">
                Loading...
            </td>
        </tr>`;

    assignmentModal.show();

    try {

        const { data, error } = await supabase
            .from("exam_assignments")
            .select("id, exam_id, intern_id, status")
            .eq("exam_id", exam.id);

        if (error) throw error;

        if (!data?.length) {

            $("assignmentTableBody").innerHTML = `
                <tr>
                    <td colspan="3" class="text-center text-muted">
                        No assignments found.
                    </td>
                </tr>`;

            return;
        }

        const internIds = data.map((item) => item.intern_id);

        const { data: internProfiles, error: profileError } =
            await supabase
                .from("profiles")
                .select("id, full_name, login_id")
                .in("id", internIds);

        if (profileError) throw profileError;

        const internMap = new Map(
            (internProfiles || []).map((intern) => [intern.id, intern])
        );

        $("assignmentTableBody").innerHTML = data.map((item) => {

            const intern = internMap.get(item.intern_id);

            return `
                <tr>

                    <td>
                        ${escapeHTML(intern?.full_name || "Unknown Intern")}
                    </td>

                    <td>
                        ${escapeHTML(intern?.login_id || "-")}
                    </td>

                    <td>
                        <span class="badge bg-light text-dark">
                            ${escapeHTML(item.status || "assigned")}
                        </span>
                    </td>

                </tr>`;

        }).join("");

    } catch (error) {

        console.error("Assignment loading error:", error);

        $("assignmentTableBody").innerHTML = `
            <tr>
                <td colspan="3" class="text-danger">
                    ${escapeHTML(error.message)}
                </td>
            </tr>`;
    }
}

/* =====================================
   QUESTION FORM UI
===================================== */

function toggleQuestionFields() {

    const type = $("questionType").value;

    const isMCQ = type === "mcq";

    $("mcqFields")?.classList.toggle("d-none", !isMCQ);

    $("codingFields")?.classList.toggle("d-none", isMCQ);

    ["optionA", "optionB", "optionC", "optionD", "correctAnswer"]
        .forEach((id) => {

            if ($(id)) {
                $(id).required = isMCQ;
            }
        });

    if ($("codingLanguage")) {
        $("codingLanguage").required = !isMCQ;
    }
}

/* =====================================
   CREATE QUESTION
===================================== */

async function createQuestion(event) {

    event.preventDefault();

    const button = $("saveQuestionButton");

    const examId = $("questionExam").value;

    const questionType = $("questionType").value;

    const questionText = $("questionText").value.trim();

    const marks = Number($("questionMarks").value);

    if (!examId || !questionText || marks <= 0) {

        showMessage(
            "Please fill all required question fields.",
            "warning"
        );

        return;
    }

    const exam = allExams.find((item) => item.id === examId);

    if (!exam) {
        showMessage("Please select a valid exam.", "warning");
        return;
    }

    if (!["mcq", "coding"].includes(questionType)) {
        showMessage("Invalid question type.", "warning");
        return;
    }

    if (
        (exam.exam_type === "mcq" && questionType !== "mcq") ||
        (exam.exam_type === "coding" && questionType !== "coding")
    ) {

        showMessage(
            `This exam accepts ${exam.exam_type.toUpperCase()} questions only.`,
            "warning"
        );

        return;
    }

    let options = null;
    let correctAnswer = null;
    let programmingLanguage = null;
    let starterCode = null;

    if (questionType === "mcq") {

        options = {
            A: $("optionA").value.trim(),
            B: $("optionB").value.trim(),
            C: $("optionC").value.trim(),
            D: $("optionD").value.trim()
        };

        if (Object.values(options).some((value) => !value)) {

            showMessage(
                "Please enter all four MCQ options.",
                "warning"
            );

            return;
        }

        correctAnswer = $("correctAnswer").value;

        if (!correctAnswer) {
            showMessage("Please select the correct answer.", "warning");
            return;
        }

    } else {

        programmingLanguage = $("codingLanguage").value;

        starterCode = $("starterCode").value;

        if (!programmingLanguage) {
            showMessage("Please select a programming language.", "warning");
            return;
        }
    }

    const currentQuestionMarks = allQuestions
        .filter((question) => question.exam_id === examId)
        .reduce((sum, question) => sum + Number(question.marks || 0), 0);

    if (currentQuestionMarks + marks > Number(exam.total_marks)) {

        showMessage(
            `Question marks exceed exam total marks. Remaining marks: ${
                Number(exam.total_marks) - currentQuestionMarks
            }.`,
            "warning"
        );

        return;
    }

    setButtonLoading(button, true, "Saving...");

    try {

        const questionPayload = {

            exam_id: examId,

            question_type: questionType,

            question_text: questionText,

            options,

            marks,

            programming_language: programmingLanguage,

            starter_code: starterCode
        };

        const { data: question, error: questionError } = await supabase
            .from("exam_questions")
            .insert(questionPayload)
            .select("id")
            .single();

        if (questionError) throw questionError;

        /*
         * Correct answers are stored separately.
         * Interns must never get access to exam_question_keys.
         */

        if (questionType === "mcq") {

            const { error: keyError } = await supabase
                .from("exam_question_keys")
                .insert({
                    question_id: question.id,
                    correct_answer: correctAnswer
                });

            if (keyError) {

                await supabase
                    .from("exam_questions")
                    .delete()
                    .eq("id", question.id);

                throw keyError;
            }
        }

        $("questionForm").reset();

        toggleQuestionFields();

        questionModal.hide();

        await loadExams();

        await loadQuestions();

        renderExams();

        renderStats();

        showMessage("Question added successfully.");

    } catch (error) {

        console.error("Create question error:", {
            message: error.message,
            details: error.details,
            hint: error.hint,
            code: error.code
        });

        showMessage(error.message || "Unable to save question.", "danger");

    } finally {

        setButtonLoading(button, false);
    }
}

/* =====================================
   LOAD QUESTIONS
===================================== */

async function loadQuestions() {

    const examId = $("questionExamFilter")?.value;

    const tbody = $("questionTableBody");

    if (!tbody) return;

    if (!examId) {

        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="text-center text-muted py-3">
                    Select an exam to view its questions.
                </td>
            </tr>`;

        return;
    }

    tbody.innerHTML = `
        <tr>
            <td colspan="4" class="text-center text-muted py-3">
                Loading questions...
            </td>
        </tr>`;

    try {

        const { data, error } = await supabase
            .from("exam_questions")
            .select(`
                id,
                exam_id,
                question_type,
                question_text,
                marks,
                difficulty,
                programming_language,
                starter_code,
                display_order,
                is_active,
                created_at
            `)
            .eq("exam_id", examId)
            .order("created_at", { ascending: true });

        if (error) throw error;

        const questions = data || [];

        if (!questions.length) {

            tbody.innerHTML = `
                <tr>
                    <td colspan="4" class="text-center text-muted py-3">
                        No questions added to this exam yet.
                    </td>
                </tr>`;

            return;
        }

        tbody.innerHTML = questions.map((question) => `
            <tr>

                <td style="min-width:240px;">
                    ${escapeHTML(question.question_text)}
                </td>

                <td>
                    <span class="exam-type-badge">
                        ${escapeHTML(String(question.question_type).toUpperCase())}
                    </span>
                </td>

                <td>
                    ${Number(question.marks || 0)}
                </td>

                <td>
                    ${escapeHTML(question.programming_language || "-")}
                </td>

            </tr>
        `).join("");

    } catch (error) {

        console.error("Load questions error:", {
            message: error.message,
            details: error.details,
            hint: error.hint,
            code: error.code
        });

        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="text-danger text-center">
                    ${escapeHTML(error.message)}
                </td>
            </tr>`;
    }
}
