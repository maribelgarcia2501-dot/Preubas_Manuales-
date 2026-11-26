
"use strict";

/* =========================================================
   MANUALHUB PRO
   Conexión con Supabase
   Sesión compartida con WEBCORP BUSINESS
   ========================================================= */

/* =========================================================
   CONFIGURACIÓN SUPABASE
   ========================================================= */

const SUPABASE_URL = "https://kayzwwgmebtsaiovkeos.supabase.co";
const SUPABASE_KEY = "sb_publishable_yj-QjGhy6RQNUzoxg3HQeg_hkZHuSyL";

const BUCKET_ARCHIVOS = "manuales";
const TABLA_ARCHIVOS = "manuales_archivos";
const TAMANO_MAXIMO = 50 * 1024 * 1024;

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY,
    {
        auth: {
            storageKey: "mensajeria-intranet-auth",
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false
        }
    }
);

/* =========================================================
   ESTADO GLOBAL
   ========================================================= */

let usuarioActual = null;
let permisoActual = null;
let permisosActuales = [];
let departamentos = [];
let manuales = [];
let manualActual = null;
let archivosPendientes = [];

let guardando = false;
let eliminandoManual = false;
let iniciando = false;
let inicializado = false;
let escuchandoSesion = false;

let favoritos = leerLocal("manualHubFavoritos");

let filtroDepartamentoActual = "";
let paginaActual = "dashboard";

let urlPrevisualizacionActual = null;

const operacionesArchivos = new Set();

/* =========================================================
   ALMACENAMIENTO LOCAL
   ========================================================= */

function leerLocal(clave) {
    try {
        const valor = JSON.parse(localStorage.getItem(clave) || "[]");
        return Array.isArray(valor) ? valor : [];
    } catch (error) {
        console.warn(`No se pudo leer ${clave}:`, error);
        return [];
    }
}

/* =========================================================
   ELEMENTOS HTML
   ========================================================= */

const $ = id => document.getElementById(id);

let elementos = {};

function obtenerElementos() {
    return {
        sidebar: $("sidebar"),
        mobileOverlay: $("mobileOverlay"),
        mobileMenu: $("mobileMenu"),

        dashboardPage: $("dashboardPage"),
        libraryPage: $("libraryPage"),
        favoritesPage: $("favoritesPage"),
        recentPage: $("recentPage"),

        breadcrumbCurrent: $("breadcrumbCurrent"),

        totalManuals: $("totalManuals"),
        totalDepartments: $("totalDepartments"),
        publishedManuals: $("publishedManuals"),
        reviewManuals: $("reviewManuals"),

        dashboardDepartments: $("dashboardDepartments"),
        featuredManuals: $("featuredManuals"),
        recentActivity: $("recentActivity"),

        manualGrid: $("manualGrid"),
        favoritesGrid: $("favoritesGrid"),
        recentGrid: $("recentGrid"),

        searchInput: $("searchInput"),
        departmentFilter: $("departmentFilter"),
        typeFilter: $("typeFilter"),
        statusFilter: $("statusFilter"),
        sortFilter: $("sortFilter"),

        resultCount: $("resultCount"),
        navManualCount: $("navManualCount"),
        emptyState: $("emptyState"),

        manualModal: $("manualModal"),
        manualForm: $("manualForm"),
        modalTitle: $("modalTitle"),

        manualId: $("manualId"),
        manualName: $("manualName"),
        manualDepartment: $("manualDepartment"),
        manualType: $("manualType"),
        manualStatus: $("manualStatus"),
        manualAuthor: $("manualAuthor"),
        manualDescription: $("manualDescription"),
        manualContent: $("manualContent"),
        manualTags: $("manualTags"),

        fileInput: $("fileInput"),
        attachmentList: $("attachmentList"),

        detailModal: $("detailModal"),
        detailTitle: $("detailTitle"),
        detailDepartment: $("detailDepartment"),
        detailMeta: $("detailMeta"),
        detailDescription: $("detailDescription"),
        detailContentTab: $("detailContentTab"),
        detailFilesTab: $("detailFilesTab"),

        previewModal: $("previewModal"),
        previewTitle: $("previewTitle"),
        previewBody: $("previewBody"),

        toast: $("toast"),
        toastMessage: $("toastMessage")
    };
}

/* =========================================================
   INICIO
   ========================================================= */

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciarManualHub);
} else {
    iniciarManualHub();
}

async function iniciarManualHub() {
    if (iniciando || inicializado) return;

    iniciando = true;
    elementos = obtenerElementos();

    configurarEventos();
    configurarIconos();

    try {
        const { data, error } = await supabaseClient.auth.getSession();

        if (error) throw error;

        if (!data.session) {
            bloquearSistema();
            mostrarError(
                "No se encontró una sesión activa de WEBCORP BUSINESS. Inicia sesión primero."
            );
            return;
        }

        usuarioActual = data.session.user;

        if (!usuarioActual || !usuarioActual.email) {
            throw new Error("No se pudo identificar al usuario autenticado.");
        }

        await cargarPermisoUsuario();
        await cargarDepartamentos();
        await cargarManuales();

        actualizarInterfazUsuario();
        mostrarPagina("dashboard");

        inicializado = true;
        configurarEscuchaSesion();

    } catch (error) {
        console.error("Error iniciando SITEMA DE MANUAL:", error);
        mostrarError(error.message || "No fue posible iniciar el sistema.");

    } finally {
        iniciando = false;
    }
}

/* =========================================================
   CONTROL DE SESIÓN COMPARTIDA
   ========================================================= */

function configurarEscuchaSesion() {
    if (escuchandoSesion) return;

    escuchandoSesion = true;

    supabaseClient.auth.onAuthStateChange((evento, session) => {
        if (evento === "SIGNED_OUT" || !session) {
            usuarioActual = null;
            permisoActual = null;
            permisosActuales = [];
            inicializado = false;

            bloquearSistema();

            mostrarError(
                "Tu sesión de WEBCORP BUSINESS ha finalizado. Inicia sesión nuevamente."
            );

            return;
        }

        if (
            evento === "SIGNED_IN" &&
            usuarioActual &&
            session.user.id !== usuarioActual.id
        ) {
            window.location.reload();
        }
    });
}

/* =========================================================
   SESIÓN Y PERMISOS
   ========================================================= */

async function cargarPermisoUsuario() {
    if (!usuarioActual?.email) {
        throw new Error("No hay un usuario autenticado.");
    }

    const correo = usuarioActual.email.trim().toLowerCase();

    const { data, error } = await supabaseClient
        .from("permisos_manuales")
        .select("*")
        .ilike("correo", correo)
        .eq("activo", true);

    if (error) {
        console.error("Error consultando permisos:", error);
        throw error;
    }

    permisosActuales = data || [];
    permisoActual = permisosActuales[0] || null;
}

function obtenerUsuarioIntranet() {
    try {
        const usuario = JSON.parse(
            sessionStorage.getItem("usuarioIntranet") || "{}"
        );

        // Evita usar datos de otra cuenta si cambia la sesión.
        if (
            usuario.id &&
            usuarioActual?.id &&
            String(usuario.id) !== String(usuarioActual.id)
        ) {
            return {};
        }

        if (
            usuario.usuario_id &&
            usuarioActual?.id &&
            String(usuario.usuario_id) !== String(usuarioActual.id)
        ) {
            return {};
        }

        return usuario;

    } catch (error) {
        console.warn("No se pudo leer la sesión de WEBCORP:", error);
        return {};
    }
}

/* =========================================================
   NORMALIZACIÓN Y DETECCIÓN DE DEPARTAMENTOS
   ========================================================= */

function normalizarCodigo(valor) {
    return String(valor ?? "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[\s_-]+/g, "");
}

function valorVerdadero(valor) {
    return valor === true ||
        String(valor).trim().toLowerCase() === "true" ||
        String(valor).trim() === "1";
}

/*
    Convierte las áreas de WEBCORP BUSINESS a los códigos
    que pueden existir en departamentos_manuales.
*/

function obtenerCodigosDepartamentoUsuario() {
    const usuario = obtenerUsuarioIntranet();

    const valores = [
        usuario.area,
        usuario.tabla,
        usuario.departamento,
        sessionStorage.getItem("areaUsuario")
    ];

    const equivalencias = {
        analista: ["analistas", "analista"],
        analistas: ["analistas", "analista"],

        backoffice: ["backoffice", "back_office"],
        back_office: ["backoffice", "back_office"],

        bodega: ["bodega"],

        contabilidad: ["contabilidad"],

        jefe: ["jefes", "jefe"],
        jefes: ["jefes", "jefe"],

        meg: ["meg"],

        marketing: ["marketing"],

        recursos: ["recursos"],

        it: ["it"],
        it2: ["it2"]
    };

    const resultado = new Set();

    valores.forEach(valor => {
        const codigo = normalizarCodigo(valor);

        if (!codigo) return;

        resultado.add(codigo);

        const equivalentes = equivalencias[codigo] || [];

        equivalentes.forEach(item => {
            resultado.add(normalizarCodigo(item));
        });
    });

    return resultado;
}

/* =========================================================
   DETECCIÓN DE IT E IT 2
   ========================================================= */

function esPersonalIT() {
    const usuario = obtenerUsuarioIntranet();

    const valores = [
        usuario.area,
        usuario.tabla,
        usuario.departamento,
        sessionStorage.getItem("areaUsuario")
    ];

    const codigos = valores.map(normalizarCodigo);

    return codigos.some(codigo =>
        codigo === "it" ||
        codigo === "it2"
    );
}

/* =========================================================
   DETECCIÓN DE ROLES
   ========================================================= */

function esAdministrador() {
    const correo = String(usuarioActual?.email || "")
        .trim()
        .toLowerCase();

    const administradoresGlobales = new Set([
        "andresquiroa@gmail.com",
        "dalessgarcia@gmail.com"
    ]);

    // IT e IT 2 son administradores globales.
    if (esPersonalIT()) return true;

    if (administradoresGlobales.has(correo)) return true;

    return permisosActuales.some(p =>
        valorVerdadero(p.activo) &&
        valorVerdadero(p.es_admin)
    );
}

function esLider() {
    return permisosActuales.some(p =>
        valorVerdadero(p.activo) &&
        valorVerdadero(p.es_lider)
    );
}

function puedeGestionar() {
    return esAdministrador() || esLider();
}

/* =========================================================
   DEPARTAMENTOS PROPIOS
   ========================================================= */

function idsDepartamentosPropios() {
    const ids = new Set();

    // Primero se toman los departamentos definidos en permisos_manuales.
    permisosActuales.forEach(permiso => {
        if (!valorVerdadero(permiso.activo)) return;

        if (permiso.departamento_id) {
            ids.add(String(permiso.departamento_id));
            return;
        }

        const valor = normalizarCodigo(permiso.departamento);

        if (!valor) return;

        const encontrado = departamentos.find(d =>
            normalizarCodigo(d.codigo) === valor ||
            normalizarCodigo(d.nombre) === valor
        );

        if (encontrado) {
            ids.add(String(encontrado.id));
        }
    });

    // Si no hay departamento asociado al permiso, se usa el área
    // guardada en la sesión compartida de WEBCORP BUSINESS.
    const codigosUsuario = obtenerCodigosDepartamentoUsuario();

    departamentos.forEach(departamento => {
        const codigo = normalizarCodigo(departamento.codigo);
        const nombre = normalizarCodigo(departamento.nombre);

        if (
            codigosUsuario.has(codigo) ||
            codigosUsuario.has(nombre)
        ) {
            ids.add(String(departamento.id));
        }
    });

    return ids;
}

/* =========================================================
   DEPARTAMENTOS GESTIONABLES
   ========================================================= */

function idsDepartamentosGestionables() {
    if (esAdministrador()) {
        return new Set(
            departamentos.map(d => String(d.id))
        );
    }

    const ids = new Set();

    permisosActuales.forEach(permiso => {
        if (
            !valorVerdadero(permiso.activo) ||
            !valorVerdadero(permiso.es_lider)
        ) {
            return;
        }

        if (permiso.departamento_id) {
            ids.add(String(permiso.departamento_id));
            return;
        }

        const codigo = normalizarCodigo(permiso.departamento);

        if (!codigo) return;

        const encontrado = departamentos.find(d =>
            normalizarCodigo(d.codigo) === codigo ||
            normalizarCodigo(d.nombre) === codigo
        );

        if (encontrado) {
            ids.add(String(encontrado.id));
        }
    });

    // Un líder solo puede gestionar el departamento que tiene asignado.
    // La detección de área no convierte a un usuario normal en líder.
    return ids;
}

function puedeGestionarDepartamento(departamentoId) {
    const seleccionado = String(departamentoId ?? "").trim();

    if (!seleccionado) return false;

    if (esAdministrador()) {
        return Boolean(obtenerDepartamento(seleccionado));
    }

    return idsDepartamentosGestionables().has(seleccionado);
}

/* =========================================================
   ACCESO A MANUALES
   ========================================================= */

function puedeAccederDepartamento(departamentoId) {
    if (esAdministrador()) return true;

    const id = String(departamentoId ?? "").trim();

    if (!id) return false;

    return idsDepartamentosPropios().has(id);
}

function puedeAccederArchivo(archivo) {
    const manual = buscarManual(archivo?.manual_id);

    return Boolean(manual) &&
        puedeAccederDepartamento(manual.departamento_id);
}

function llenarSelectorFormulario() {
    const select = elementos.manualDepartment;

    if (!select) return;

    const idsGestionables = idsDepartamentosGestionables();

    const permitidos = departamentos.filter(d =>
        idsGestionables.has(String(d.id))
    );

    select.innerHTML =
        '<option value="">Seleccionar departamento</option>' +
        permitidos.map(d =>
            `<option value="${escaparHTML(d.id)}">${escaparHTML(d.nombre)}</option>`
        ).join("");
}

/* =========================================================
   USUARIO
   ========================================================= */

function actualizarInterfazUsuario() {
    const usuarioIntranet = obtenerUsuarioIntranet();

    const nombre =
        usuarioIntranet.nombreCompleto ||
        [
            usuarioIntranet.nombre,
            usuarioIntranet.apellido
        ].filter(Boolean).join(" ") ||
        usuarioActual?.user_metadata?.nombre ||
        usuarioActual?.user_metadata?.full_name ||
        usuarioActual?.email?.split("@")[0] ||
        "Usuario";

    const avatar = document.querySelector(".avatar");
    const topAvatar = document.querySelector(".top-avatar");
    const userInfo = document.querySelector(".user-info");

    const iniciales = nombre
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map(p => p[0].toUpperCase())
        .join("");

    if (avatar) avatar.textContent = iniciales;
    if (topAvatar) topAvatar.textContent = iniciales;

    if (userInfo) {
        const rol = esAdministrador()
            ? "Administrador"
            : esLider()
                ? "Líder de departamento"
                : "Usuario";

        userInfo.innerHTML = `
            <strong>${escaparHTML(nombre)}</strong>
            <small>${rol}</small>
        `;
    }

    const visible = puedeGestionar();

    [
        "newManualDashboard",
        "newManualLibrary"
    ].forEach(id => {
        const boton = $(id);
        if (boton) boton.style.display = visible ? "" : "none";
    });
}

/* =========================================================
   DEPARTAMENTOS
   ========================================================= */

async function cargarDepartamentos() {
    const { data, error } = await supabaseClient
        .from("departamentos_manuales")
        .select("*")
        .eq("activo", true)
        .order("nombre");

    if (error) throw error;

    departamentos = data || [];

    renderizarDepartamentos();
}

function departamentosVisibles() {
    if (esAdministrador()) return departamentos;

    const propios = idsDepartamentosPropios();

    return departamentos.filter(d =>
        propios.has(String(d.id))
    );
}

function renderizarDepartamentos() {
    const visibles = departamentosVisibles();
    const menu = $("departmentMenu");

    if (menu) {
        menu.innerHTML = "";

        visibles.forEach(departamento => {
            const boton = document.createElement("button");

            boton.type = "button";
            boton.dataset.departmentId = departamento.id;

            boton.innerHTML = `
                <i data-lucide="${obtenerIconoDepartamento(departamento.codigo)}"></i>
                ${escaparHTML(departamento.nombre)}
            `;

            boton.addEventListener("click", () => {
                abrirDepartamento(departamento.id);
            });

            menu.appendChild(boton);
        });
    }

    const filtro = elementos.departmentFilter;

    if (filtro) {
        filtro.innerHTML =
            '<option value="">Todos mis departamentos</option>';

        visibles.forEach(departamento => {
            filtro.insertAdjacentHTML(
                "beforeend",
                `<option value="${escaparHTML(departamento.id)}">${escaparHTML(departamento.nombre)}</option>`
            );
        });
    }

    llenarSelectorFormulario();

    if (elementos.totalDepartments) {
        elementos.totalDepartments.textContent = visibles.length;
    }

    configurarIconos();
}

function obtenerIconoDepartamento(codigo) {
    const iconos = {
        recursos: "users",
        meg: "briefcase-business",
        operaciones: "workflow",
        it: "monitor",
        it2: "monitor",
        bodega: "warehouse",
        backoffice: "clipboard-list",
        back_office: "clipboard-list",
        analistas: "bar-chart-3",
        analista: "bar-chart-3",
        marketing: "megaphone",
        contabilidad: "calculator",
        jefes: "users",
        jefe: "users"
    };

    return iconos[normalizarCodigo(codigo)] || "building-2";
}

function abrirDepartamento(id) {
    const departamentoId = String(id);

    if (!puedeAccederDepartamento(departamentoId)) {
        mostrarToast("No tienes acceso a ese departamento.");
        return;
    }

    filtroDepartamentoActual = departamentoId;

    if (elementos.searchInput) elementos.searchInput.value = "";
    if (elementos.typeFilter) elementos.typeFilter.value = "";
    if (elementos.statusFilter) elementos.statusFilter.value = "";

    if (elementos.departmentFilter) {
        elementos.departmentFilter.value = departamentoId;
    }

    mostrarPagina("library");
    filtrarManuales();
    marcarDepartamentoActivo();

    window.scrollTo({ top: 0, behavior: "smooth" });

    document.querySelector(".main-content")?.scrollTo?.({
        top: 0,
        behavior: "smooth"
    });
}

function limpiarFiltros() {
    filtroDepartamentoActual = "";

    if (elementos.searchInput) elementos.searchInput.value = "";
    if (elementos.departmentFilter) elementos.departmentFilter.value = "";
    if (elementos.typeFilter) elementos.typeFilter.value = "";
    if (elementos.statusFilter) elementos.statusFilter.value = "";

    marcarDepartamentoActivo();
}

function marcarDepartamentoActivo() {
    document.querySelectorAll("#departmentMenu button")
        .forEach(boton => {
            boton.classList.toggle(
                "active",
                Boolean(filtroDepartamentoActual) &&
                boton.dataset.departmentId === filtroDepartamentoActual
            );
        });
}

/* =========================================================
   MANUALES
   ========================================================= */

async function cargarManuales() {
    const { data, error } = await supabaseClient
        .from("manuales")
        .select(`
            *,
            departamento:departamentos_manuales(
                id,
                nombre,
                codigo
            )
        `)
        .eq("activo", true)
        .order("actualizado_en", { ascending: false });

    if (error) throw error;

    // FILTRO PRINCIPAL:
    // Los usuarios normales solo reciben los manuales de su departamento.
    // IT, IT 2 y los administradores conservan acceso global.
    const todos = data || [];

    manuales = esAdministrador()
        ? todos
        : todos.filter(manual =>
            puedeAccederDepartamento(manual.departamento_id)
        );

    // Eliminar favoritos que ya no son visibles para ese usuario.
    const idsVisibles = new Set(manuales.map(m => String(m.id)));

    favoritos = favoritos.filter(id =>
        idsVisibles.has(String(id))
    );

    localStorage.setItem(
        "manualHubFavoritos",
        JSON.stringify(favoritos)
    );

    actualizarDashboard();
    filtrarManuales();
    renderizarFavoritos();
    renderizarRecientes();

    if (elementos.navManualCount) {
        elementos.navManualCount.textContent = manuales.length;
    }
}

function obtenerDepartamento(id) {
    return departamentos.find(d =>
        String(d.id) === String(id)
    );
}

function nombreDepartamento(manual) {
    return manual.departamento?.nombre ||
        obtenerDepartamento(manual.departamento_id)?.nombre ||
        "Sin departamento";
}

function buscarManual(id) {
    return manuales.find(m =>
        String(m.id) === String(id)
    );
}

/* =========================================================
   DASHBOARD
   ========================================================= */

function actualizarDashboard() {
    if (elementos.totalManuals) {
        elementos.totalManuals.textContent = manuales.length;
    }

    if (elementos.publishedManuals) {
        elementos.publishedManuals.textContent =
            manuales.filter(m => m.estado === "Publicado").length;
    }

    if (elementos.reviewManuals) {
        elementos.reviewManuals.textContent =
            manuales.filter(m => m.estado === "En revisión").length;
    }

    renderizarDepartamentosDashboard();
    renderizarDestacados();
    renderizarActividad();
}

function renderizarDepartamentosDashboard() {
    const contenedor = elementos.dashboardDepartments;

    if (!contenedor) return;

    contenedor.innerHTML = "";

    departamentosVisibles().forEach(departamento => {
        const cantidad = manuales.filter(
            m => String(m.departamento_id) === String(departamento.id)
        ).length;

        const tarjeta = document.createElement("button");

        tarjeta.type = "button";
        tarjeta.className = "department-card";
        tarjeta.dataset.departmentId = departamento.id;

        tarjeta.innerHTML = `
            <div class="department-card-icon">
                <i data-lucide="${obtenerIconoDepartamento(departamento.codigo)}"></i>
            </div>
            <div class="department-card-info">
                <strong>${escaparHTML(departamento.nombre)}</strong>
                <span>${cantidad} manual${cantidad === 1 ? "" : "es"}</span>
            </div>
        `;

        tarjeta.addEventListener("click", () => {
            abrirDepartamento(departamento.id);
        });

        contenedor.appendChild(tarjeta);
    });

    configurarIconos();
}

function renderizarDestacados() {
    const contenedor = elementos.featuredManuals;

    if (!contenedor) return;

    const destacados = manuales
        .filter(m => m.destacado)
        .slice(0, 5);

    contenedor.innerHTML = "";

    if (!destacados.length) {
        contenedor.innerHTML = mensajeVacio("No hay manuales destacados.");
        return;
    }

    destacados.forEach(manual => {
        contenedor.appendChild(crearElementoListaManual(manual));
    });

    configurarIconos();
}

function crearElementoListaManual(manual) {
    const item = document.createElement("div");

    item.className = "manual-list-item";

    item.innerHTML = `
        <div class="manual-list-icon">
            <i data-lucide="file-text"></i>
        </div>
        <div class="manual-list-info">
            <strong>${escaparHTML(manual.nombre)}</strong>
            <small>${escaparHTML(nombreDepartamento(manual))}</small>
        </div>
    `;

    item.addEventListener("click", () => abrirDetalle(manual.id));

    return item;
}

function renderizarActividad() {
    const contenedor = elementos.recentActivity;

    if (!contenedor) return;

    contenedor.innerHTML = "";

    const recientes = [...manuales]
        .sort((a, b) =>
            new Date(b.actualizado_en) - new Date(a.actualizado_en)
        )
        .slice(0, 5);

    if (!recientes.length) {
        contenedor.innerHTML = mensajeVacio("Todavía no hay actividad.");
        return;
    }

    recientes.forEach(manual => {
        const item = document.createElement("div");

        item.className = "activity-item";

        item.innerHTML = `
            <span class="activity-dot"></span>
            <div>
                <strong>${escaparHTML(manual.nombre)}</strong>
                <small>Actualizado ${formatearFecha(manual.actualizado_en)}</small>
            </div>
        `;

        item.addEventListener("click", () => abrirDetalle(manual.id));

        contenedor.appendChild(item);
    });
}

/* =========================================================
   BIBLIOTECA Y FILTROS
   ========================================================= */

function filtrarManuales() {
    const texto = (
        elementos.searchInput?.value || ""
    ).toLowerCase().trim();

    const departamento = elementos.departmentFilter
        ? elementos.departmentFilter.value
        : filtroDepartamentoActual;

    filtroDepartamentoActual = departamento || "";

    const tipo = elementos.typeFilter?.value || "";
    const estado = elementos.statusFilter?.value || "";
    const orden = elementos.sortFilter?.value || "updated";

    const resultado = manuales.filter(manual => {
        // Protección adicional, aunque manuales ya está filtrado.
        if (!puedeAccederDepartamento(manual.departamento_id)) {
            return false;
        }

        const campos = [
            manual.nombre,
            manual.descripcion,
            manual.contenido
        ];

        const coincideTexto = !texto || campos.some(campo =>
            String(campo ?? "").toLowerCase().includes(texto)
        ) || (manual.etiquetas || []).some(e =>
            String(e).toLowerCase().includes(texto)
        );

        const coincideDepartamento =
            !departamento ||
            String(manual.departamento_id) === String(departamento);

        const coincideTipo = !tipo || manual.tipo === tipo;
        const coincideEstado = !estado || manual.estado === estado;

        return coincideTexto &&
            coincideDepartamento &&
            coincideTipo &&
            coincideEstado;
    });

    if (orden === "name") {
        resultado.sort((a, b) =>
            String(a.nombre).localeCompare(String(b.nombre))
        );

    } else if (orden === "department") {
        resultado.sort((a, b) =>
            nombreDepartamento(a).localeCompare(nombreDepartamento(b))
        );

    } else {
        resultado.sort((a, b) =>
            new Date(b.actualizado_en) - new Date(a.actualizado_en)
        );
    }

    renderizarBiblioteca(resultado);
    marcarDepartamentoActivo();
}

function renderizarBiblioteca(lista) {
    const contenedor = elementos.manualGrid;

    if (!contenedor) return;

    contenedor.innerHTML = "";

    if (elementos.resultCount) {
        elementos.resultCount.textContent =
            `${lista.length} documento${lista.length === 1 ? "" : "s"}`;
    }

    if (elementos.emptyState) {
        elementos.emptyState.classList.toggle("hidden", lista.length > 0);
    }

    lista.forEach(manual => {
        contenedor.appendChild(crearTarjetaManual(manual));
    });

    configurarIconos();
}

/* =========================================================
   TARJETAS DE MANUALES
   ========================================================= */

function crearTarjetaManual(manual) {
    const tarjeta = document.createElement("article");

    tarjeta.className = "manual-card";

    const favorito = favoritos.includes(manual.id);
    const puedeEditar = puedeGestionarDepartamento(manual.departamento_id);

    tarjeta.innerHTML = `
        <div class="manual-card-top">
            <div class="manual-card-icon">
                <i data-lucide="file-text"></i>
            </div>

            <button type="button" class="icon-button favorite-button ${favorito ? "active" : ""}"
                data-action="favorite" title="Favorito">
                <i data-lucide="star"></i>
            </button>

            ${puedeEditar ? `
                <button type="button" class="icon-button"
                    data-action="edit" title="Editar manual">
                    <i data-lucide="pencil"></i>
                </button>

                <button type="button" class="icon-button"
                    data-action="delete" title="Eliminar manual">
                    <i data-lucide="trash-2"></i>
                </button>
            ` : ""}
        </div>

        <div class="manual-card-content">
            <span class="manual-department">
                ${escaparHTML(nombreDepartamento(manual))}
            </span>

            <h3>${escaparHTML(manual.nombre)}</h3>

            <p>${escaparHTML(manual.descripcion || "Sin descripción disponible.")}</p>

            <div class="manual-card-meta">
                <span>${escaparHTML(manual.tipo || "Otro")}</span>
                <span class="status-badge ${claseEstado(manual.estado)}">
                    ${escaparHTML(manual.estado)}
                </span>
            </div>
        </div>

        <div class="manual-card-footer">
            <small>${formatearFecha(manual.actualizado_en)}</small>
            <button type="button" class="text-button" data-action="view">
                Ver manual <i data-lucide="arrow-up-right"></i>
            </button>
        </div>
    `;

    tarjeta.querySelector('[data-action="favorite"]')
        .addEventListener("click", evento => {
            evento.stopPropagation();
            alternarFavorito(manual.id);
        });

    tarjeta.querySelector('[data-action="edit"]')
        ?.addEventListener("click", evento => {
            evento.stopPropagation();
            abrirFormulario(manual.id);
        });

    tarjeta.querySelector('[data-action="delete"]')
        ?.addEventListener("click", evento => {
            evento.stopPropagation();
            eliminarManual(manual.id);
        });

    tarjeta.querySelector('[data-action="view"]')
        .addEventListener("click", () => abrirDetalle(manual.id));

    tarjeta.querySelector("h3")
        .addEventListener("click", () => abrirDetalle(manual.id));

    return tarjeta;
}

function claseEstado(estado) {
    if (estado === "Publicado") return "status-published";
    if (estado === "En revisión") return "status-review";
    return "status-draft";
}

/* =========================================================
   FAVORITOS
   ========================================================= */

function alternarFavorito(id) {
    if (!buscarManual(id)) {
        mostrarToast("No puedes agregar ese manual a favoritos.");
        return;
    }

    if (favoritos.includes(id)) {
        favoritos = favoritos.filter(f => f !== id);
        mostrarToast("Se quitó de favoritos");
    } else {
        favoritos.push(id);
        mostrarToast("Agregado a favoritos");
    }

    localStorage.setItem("manualHubFavoritos", JSON.stringify(favoritos));

    filtrarManuales();
    renderizarFavoritos();
    renderizarRecientes();
}

function renderizarFavoritos() {
    const contenedor = elementos.favoritesGrid;

    if (!contenedor) return;

    const lista = manuales.filter(m =>
        favoritos.includes(m.id) &&
        puedeAccederDepartamento(m.departamento_id)
    );

    contenedor.innerHTML = "";

    lista.forEach(manual => {
        contenedor.appendChild(crearTarjetaManual(manual));
    });

    const vacio = $("favoritesEmpty");

    if (vacio) {
        vacio.classList.toggle("hidden", lista.length > 0);
    }

    configurarIconos();
}

/* =========================================================
   RECIENTES
   ========================================================= */

function renderizarRecientes() {
    const contenedor = elementos.recentGrid;

    if (!contenedor) return;

    const lista = [...manuales]
        .filter(m => puedeAccederDepartamento(m.departamento_id))
        .sort((a, b) =>
            new Date(b.actualizado_en) - new Date(a.actualizado_en)
        )
        .slice(0, 20);

    contenedor.innerHTML = "";

    lista.forEach(manual => {
        contenedor.appendChild(crearTarjetaManual(manual));
    });

    configurarIconos();
}

/* =========================================================
   NAVEGACIÓN
   ========================================================= */

function mostrarPagina(nombre) {
    const paginas = {
        dashboard: "dashboardPage",
        library: "libraryPage",
        favorites: "favoritesPage",
        recent: "recentPage"
    };

    Object.entries(paginas).forEach(([key, id]) => {
        const pagina = $(id);

        if (pagina) {
            pagina.classList.toggle("active", key === nombre);
        }
    });

    paginaActual = nombre;

    document.querySelectorAll(".nav-link[data-page]")
        .forEach(boton => {
            boton.classList.toggle("active", boton.dataset.page === nombre);
        });

    const nombres = {
        dashboard: "Panel principal",
        library: "Biblioteca de manuales",
        favorites: "Favoritos",
        recent: "Actualizados recientemente"
    };

    if (elementos.breadcrumbCurrent) {
        elementos.breadcrumbCurrent.textContent = nombres[nombre] || nombre;
    }

    if (nombre === "favorites") renderizarFavoritos();
    if (nombre === "recent") renderizarRecientes();

    cerrarSidebarMovil();
}

/* =========================================================
   FORMULARIO
   ========================================================= */

function abrirFormulario(id = null) {
    if (!puedeGestionar()) {
        mostrarToast("No tienes permisos para crear manuales");
        return;
    }

    if (!elementos.manualForm) {
        mostrarError("No se encontró el formulario de manuales.");
        return;
    }

    manualActual = null;
    archivosPendientes = [];

    llenarSelectorFormulario();
    elementos.manualForm.reset();

    elementos.manualId.value = "";

    if (id) {
        const manual = buscarManual(id);

        if (!manual) return;

        if (!puedeGestionarDepartamento(manual.departamento_id)) {
            mostrarToast("No puedes modificar manuales de otro departamento");
            return;
        }

        manualActual = manual;

        elementos.manualId.value = manual.id;
        elementos.manualName.value = manual.nombre || "";
        elementos.manualDepartment.value = String(manual.departamento_id);
        elementos.manualType.value = manual.tipo || "Otro";
        elementos.manualStatus.value = manual.estado || "Publicado";
        elementos.manualAuthor.value = manual.responsable || "";
        elementos.manualDescription.value = manual.descripcion || "";
        elementos.manualContent.value = manual.contenido || "";
        elementos.manualTags.value = (manual.etiquetas || []).join(", ");

        elementos.modalTitle.textContent = "Editar manual";

        if ($("saveManualButton")) {
            $("saveManualButton").innerHTML =
                '<i data-lucide="save"></i> Actualizar manual';
        }

    } else {
        elementos.modalTitle.textContent = "Crear nuevo manual";

        const permitidos = [...idsDepartamentosGestionables()];

        elementos.manualDepartment.value =
            !esAdministrador() && permitidos.length === 1
                ? permitidos[0]
                : "";

        if ($("saveManualButton")) {
            $("saveManualButton").innerHTML =
                '<i data-lucide="save"></i> Guardar manual';
        }
    }

    if (elementos.manualDepartment) {
        elementos.manualDepartment.disabled = false;
    }

    elementos.manualModal?.classList.add("active");

    renderizarArchivosPendientes();
    configurarIconos();
}

function cerrarFormulario() {
    elementos.manualModal?.classList.remove("active");

    if (elementos.manualDepartment) {
        elementos.manualDepartment.disabled = false;
    }

    archivosPendientes = [];
    renderizarArchivosPendientes();
}

/* =========================================================
   GUARDAR MANUAL
   ========================================================= */

async function guardarManual(evento) {
    evento.preventDefault();

    if (guardando) return;

    if (!usuarioActual) {
        mostrarToast("No hay una sesión activa.");
        return;
    }

    if (!puedeGestionar()) {
        mostrarToast("No tienes permisos para guardar manuales");
        return;
    }

    const id = elementos.manualId.value;
    const departamentoId = elementos.manualDepartment.value;

    if (!departamentoId) {
        mostrarToast("Selecciona un departamento");
        return;
    }

    if (!puedeGestionarDepartamento(departamentoId)) {
        mostrarToast("No puedes gestionar ese departamento");
        return;
    }

    if (id) {
        const manualExistente = buscarManual(id);

        if (
            !manualExistente ||
            !puedeGestionarDepartamento(manualExistente.departamento_id)
        ) {
            mostrarToast("No puedes modificar este manual.");
            return;
        }
    }

    const nombre = elementos.manualName.value.trim();

    if (!nombre) {
        mostrarToast("Escribe el nombre del manual");
        return;
    }

    const etiquetas = elementos.manualTags.value
        .split(",")
        .map(t => t.trim())
        .filter(Boolean);

    const datos = {
        nombre,
        departamento_id: departamentoId,
        tipo: elementos.manualType.value,
        estado: elementos.manualStatus.value,
        responsable: elementos.manualAuthor.value.trim() || null,
        descripcion: elementos.manualDescription.value.trim() || null,
        contenido: elementos.manualContent.value.trim() || null,
        etiquetas,
        actualizado_por: usuarioActual.id,
        actualizado_en: new Date().toISOString()
    };

    if (!id) {
        datos.creado_por = usuarioActual.id;
        datos.activo = true;
    }

    const boton = $("saveManualButton");

    guardando = true;
    if (boton) boton.disabled = true;

    try {
        let respuesta;

        if (id) {
            respuesta = await supabaseClient
                .from("manuales")
                .update(datos)
                .eq("id", id)
                .select()
                .single();
        } else {
            respuesta = await supabaseClient
                .from("manuales")
                .insert(datos)
                .select()
                .single();
        }

        if (respuesta.error) throw respuesta.error;

        const manualGuardado = respuesta.data;

        let fallidos = [];

        if (archivosPendientes.length) {
            fallidos = await subirArchivos(manualGuardado);
        }

        if (fallidos.length) {
            mostrarToast(
                `Manual guardado, pero no se subieron: ${fallidos.join(", ")}`
            );
        } else {
            mostrarToast(
                id ? "Manual actualizado correctamente" : "Manual creado correctamente"
            );
        }

        cerrarFormulario();
        await cargarManuales();

    } catch (error) {
        console.error("Error guardando manual:", error);
        mostrarError(error.message || "No fue posible guardar el manual.");

    } finally {
        guardando = false;
        if (boton) boton.disabled = false;
    }
}

/* =========================================================
   ARCHIVOS ADJUNTOS
   ========================================================= */

function nombreSeguro(nombre) {
    return String(nombre)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9._-]/g, "_");
}

function validarArchivo(archivo) {
    if (!archivo) return false;

    if (archivo.size > TAMANO_MAXIMO) {
        mostrarToast(`${archivo.name} supera los 50 MB`);
        return false;
    }

    if (archivo.size === 0) {
        mostrarToast(`${archivo.name} está vacío`);
        return false;
    }

    return true;
}

async function subirArchivos(manual) {
    const fallidos = [];
    const manualId = manual?.id;
    const departamento = obtenerDepartamento(manual?.departamento_id);

    const codigoDepartamento = String(departamento?.codigo || "")
        .trim()
        .toLowerCase();

    if (!archivosPendientes.length) return fallidos;

    if (!manualId || !/^[a-z0-9_-]+$/.test(codigoDepartamento)) {
        throw new Error(
            "No se pudo determinar el departamento del manual. Verifica su código en departamentos_manuales."
        );
    }

    const correoActual = String(usuarioActual?.email || "")
        .trim()
        .toLowerCase();

    const lideresContabilidad = new Set([
        "auditor.procesos@webcorpbusiness.com",
        "auxiliarcontable@webcorpbusiness.com"
    ]);

    if (
        lideresContabilidad.has(correoActual) &&
        codigoDepartamento !== "contabilidad"
    ) {
        throw new Error(
            "Los líderes de Contabilidad solamente pueden administrar archivos de Contabilidad."
        );
    }

    if (!puedeGestionarDepartamento(manual.departamento_id)) {
        throw new Error(
            "No tienes permisos para subir archivos en este departamento."
        );
    }

    const { data: sesionData, error: sesionError } =
        await supabaseClient.auth.getSession();

    if (sesionError) throw sesionError;

    const sesion = sesionData?.session;

    if (!sesion?.access_token || !sesion?.user?.id) {
        throw new Error(
            "No hay una sesión activa para subir archivos. Inicia sesión nuevamente en WEBCORP BUSINESS."
        );
    }

    const { data: usuarioVerificado, error: usuarioError } =
        await supabaseClient.auth.getUser();

    if (usuarioError) throw usuarioError;

    const usuarioAuth = usuarioVerificado?.user;

    if (!usuarioAuth?.id || usuarioAuth.id !== sesion.user.id) {
        throw new Error(
            "No se pudo validar la identidad de la sesión. Vuelve a iniciar sesión."
        );
    }

    if (usuarioActual?.id && usuarioAuth.id !== usuarioActual.id) {
        throw new Error(
            "La sesión pertenece a otra cuenta. Recarga El sistema de manuales e inicia sesión con tu cuenta correcta."
        );
    }

    console.info("Sistema de manuales: sesión validada para Storage", {
        correo: usuarioAuth.email,
        bucket: BUCKET_ARCHIVOS,
        departamento: codigoDepartamento,
        manualId
    });

    for (const archivo of archivosPendientes) {
        if (!validarArchivo(archivo)) {
            fallidos.push(archivo.name);
            continue;
        }

        const identificador =
            typeof crypto !== "undefined" &&
            typeof crypto.randomUUID === "function"
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

        const ruta =
            `${codigoDepartamento}/${manualId}/${identificador}-${nombreSeguro(archivo.name)}`;

        let archivoSubido = false;

        try {
            const { data: subidaData, error: subidaError } =
                await supabaseClient.storage
                    .from(BUCKET_ARCHIVOS)
                    .upload(ruta, archivo, {
                        cacheControl: "3600",
                        upsert: false,
                        contentType: archivo.type || "application/octet-stream"
                    });

            if (subidaError) throw subidaError;

            archivoSubido = true;

            const { error: registroError } = await supabaseClient
                .from(TABLA_ARCHIVOS)
                .insert({
                    manual_id: manualId,
                    nombre: archivo.name,
                    ruta: subidaData?.path || ruta,
                    tipo: archivo.type || null,
                    tamano: archivo.size,
                    creado_por: usuarioAuth.id
                });

            if (registroError) throw registroError;

            console.info("Archivo registrado correctamente:", archivo.name);

        } catch (error) {
            console.error("Error real al subir archivo:", {
                archivo: archivo.name,
                bucket: BUCKET_ARCHIVOS,
                ruta,
                correo: usuarioAuth.email,
                codigo: error?.code,
                statusCode: error?.statusCode,
                mensaje: error?.message,
                detalles: error?.details,
                hint: error?.hint
            });

            if (archivoSubido) {
                const { error: limpiezaError } = await supabaseClient.storage
                    .from(BUCKET_ARCHIVOS)
                    .remove([ruta]);

                if (limpiezaError) {
                    console.error(
                        "No se pudo limpiar el archivo huérfano:",
                        limpiezaError
                    );
                }
            }

            fallidos.push(archivo.name);

            mostrarError(
                `No se pudo subir ${archivo.name}: ${error?.message || "Error desconocido"}`
            );
        }
    }

    return fallidos;
}

async function obtenerArchivosManual(manualId) {
    const { data, error } = await supabaseClient
        .from(TABLA_ARCHIVOS)
        .select("*")
        .eq("manual_id", manualId)
        .order("creado_en", { ascending: false });

    if (error) {
        console.error("Error cargando archivos:", error);

        mostrarError(
            `No se pudieron cargar los archivos: ${error.message || "Error desconocido"}`
        );

        return [];
    }

    return data || [];
}

/* =========================================================
   OBTENER ARCHIVO DESDE STORAGE
   ========================================================= */

function tipoMimeArchivo(archivo) {
    const tipo = String(archivo.tipo || "").toLowerCase();

    if (tipo && tipo !== "application/octet-stream") {
        return tipo;
    }

    const nombre = String(archivo.nombre || "").toLowerCase();

    const porExtension = {
        pdf: "application/pdf",
        png: "image/png",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        gif: "image/gif",
        webp: "image/webp",
        svg: "image/svg+xml",
        mp4: "video/mp4",
        webm: "video/webm",
        mov: "video/quicktime",
        txt: "text/plain",
        csv: "text/csv",
        json: "application/json"
    };

    const extension = nombre.includes(".") ? nombre.split(".").pop() : "";

    return porExtension[extension] || tipo || "application/octet-stream";
}

async function obtenerBlobArchivo(archivo) {
    if (!archivo?.ruta) {
        throw new Error("El archivo no tiene una ruta registrada.");
    }

    const { data, error } = await supabaseClient.storage
        .from(BUCKET_ARCHIVOS)
        .download(archivo.ruta);

    if (error) {
        console.error("Error descargando de Storage:", {
            ruta: archivo.ruta,
            bucket: BUCKET_ARCHIVOS,
            mensaje: error?.message,
            status: error?.status,
            statusCode: error?.statusCode
        });

        throw error;
    }

    if (!data) throw new Error("Storage no devolvió el archivo.");

    return new Blob([data], { type: tipoMimeArchivo(archivo) });
}

async function obtenerUrlArchivo(archivo, descargar = false) {
    const opciones = descargar ? { download: archivo.nombre } : undefined;

    const { data, error } = await supabaseClient.storage
        .from(BUCKET_ARCHIVOS)
        .createSignedUrl(archivo.ruta, 3600, opciones);

    if (error) throw error;

    return data.signedUrl;
}

/* =========================================================
   CARGAR ARCHIVOS DEL DETALLE
   ========================================================= */

async function cargarArchivosDetalle(manual) {
    const contenedor = elementos.detailFilesTab;

    if (!contenedor) return;

    const contador = $("detailFileCount");

    contenedor.innerHTML = `
        <div class="attachment-list">
            <p>Cargando archivos...</p>
        </div>
    `;

    const archivos = await obtenerArchivosManual(manual.id);

    if (
        !manualActual ||
        String(manualActual.id) !== String(manual.id)
    ) {
        return;
    }

    if (contador) contador.textContent = archivos.length;

    const lista = document.createElement("div");
    lista.className = "attachment-list";

    if (!archivos.length) {
        lista.innerHTML = "<p>No hay archivos adjuntos.</p>";
        contenedor.innerHTML = "";
        contenedor.appendChild(lista);
        return;
    }

    const puedeEditar =
        puedeGestionarDepartamento(manual.departamento_id);

    archivos.forEach(archivo => {
        const item = document.createElement("div");
        item.className = "attachment-item";

        item.innerHTML = `
            <div class="attachment-icon">
                <i data-lucide="file"></i>
            </div>
            <div class="attachment-info">
                <strong>${escaparHTML(archivo.nombre)}</strong>
                <small>${formatearTamano(archivo.tamano || 0)}</small>
            </div>
            <button type="button" class="icon-button" data-action="preview" title="Ver">
                <i data-lucide="eye"></i>
            </button>
            <button type="button" class="icon-button" data-action="download" title="Descargar">
                <i data-lucide="download"></i>
            </button>
            ${puedeEditar ? `
                <button type="button" class="icon-button" data-action="remove" title="Eliminar archivo">
                    <i data-lucide="trash-2"></i>
                </button>
            ` : ""}
        `;

        item.querySelector('[data-action="preview"]')
            .addEventListener("click", () => previsualizarArchivo(archivo));

        item.querySelector('[data-action="download"]')
            .addEventListener("click", () => descargarArchivo(archivo));

        item.querySelector('[data-action="remove"]')
            ?.addEventListener("click", () => eliminarArchivo(archivo, manual));

        lista.appendChild(item);
    });

    contenedor.innerHTML = "";
    contenedor.appendChild(lista);

    configurarIconos();
}

/* =========================================================
   DESCARGAR ARCHIVO
   ========================================================= */

async function descargarArchivo(archivo) {
    if (!puedeAccederArchivo(archivo)) {
        mostrarToast("No tienes acceso a este archivo");
        return;
    }

    try {
        mostrarToast("Preparando descarga...");

        const blob = await obtenerBlobArchivo(archivo);
        const url = URL.createObjectURL(blob);

        const enlace = document.createElement("a");

        enlace.href = url;
        enlace.download = archivo.nombre || "archivo";
        enlace.rel = "noopener";

        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();

        setTimeout(() => URL.revokeObjectURL(url), 60000);

    } catch (error) {
        console.error("Error descargando archivo:", error);

        mostrarError(
            `No fue posible descargar el archivo: ${error?.message || "Error desconocido"}`
        );
    }
}

/* =========================================================
   PREVISUALIZAR ARCHIVO
   ========================================================= */

function liberarPrevisualizacion() {
    if (urlPrevisualizacionActual) {
        URL.revokeObjectURL(urlPrevisualizacionActual);
        urlPrevisualizacionActual = null;
    }

    if (elementos.previewBody) {
        elementos.previewBody.innerHTML = "";
    }
}

async function previsualizarArchivo(archivo) {
    if (!puedeAccederArchivo(archivo)) {
        mostrarToast("No tienes acceso a este archivo");
        return;
    }

    try {
        mostrarToast("Abriendo archivo...");

        const blob = await obtenerBlobArchivo(archivo);

        liberarPrevisualizacion();

        const url = URL.createObjectURL(blob);
        urlPrevisualizacionActual = url;

        const tipo = blob.type.toLowerCase();
        const nombre = String(archivo.nombre || "").toLowerCase();

        elementos.previewTitle.textContent = archivo.nombre;
        elementos.previewBody.innerHTML = "";

        if (tipo.startsWith("image/")) {
            const img = document.createElement("img");
            img.src = url;
            img.alt = archivo.nombre;
            img.style.maxWidth = "100%";
            elementos.previewBody.appendChild(img);

        } else if (tipo === "application/pdf" || nombre.endsWith(".pdf")) {
            const frame = document.createElement("iframe");
            frame.src = url;
            frame.title = archivo.nombre;
            frame.style.width = "100%";
            frame.style.height = "70vh";
            frame.style.border = "0";
            elementos.previewBody.appendChild(frame);

        } else if (tipo.startsWith("video/")) {
            const video = document.createElement("video");
            video.src = url;
            video.controls = true;
            video.style.maxWidth = "100%";
            elementos.previewBody.appendChild(video);

        } else {
            elementos.previewBody.innerHTML = `
                <p>Este tipo de archivo no se puede previsualizar.</p>
            `;

            const boton = document.createElement("button");
            boton.type = "button";
            boton.className = "text-button";
            boton.textContent = "Descargar archivo";
            boton.addEventListener("click", () => descargarArchivo(archivo));

            elementos.previewBody.appendChild(boton);
        }

        elementos.previewModal?.classList.add("active");

    } catch (error) {
        console.error("Error abriendo archivo:", error);

        mostrarError(
            `No fue posible abrir el archivo: ${error?.message || "Error desconocido"}`
        );
    }
}

/* =========================================================
   ELIMINAR ARCHIVO
   ========================================================= */

async function eliminarArchivo(archivo, manual) {
    if (!puedeGestionarDepartamento(manual.departamento_id)) {
        mostrarToast("No tienes permiso para eliminar este archivo");
        return;
    }

    const clave = String(archivo.id);

    if (operacionesArchivos.has(clave)) return;

    if (!confirm(`¿Eliminar el archivo "${archivo.nombre}"?`)) return;

    operacionesArchivos.add(clave);

    try {
        const registro = await supabaseClient
            .from(TABLA_ARCHIVOS)
            .delete()
            .eq("id", archivo.id)
            .eq("manual_id", manual.id);

        if (registro.error) throw registro.error;

        const almacen = await supabaseClient.storage
            .from(BUCKET_ARCHIVOS)
            .remove([archivo.ruta]);

        if (almacen.error) {
            console.error(
                "El registro se eliminó, pero no se pudo borrar el archivo de Storage:",
                almacen.error
            );

            mostrarToast("Registro eliminado; no se pudo limpiar Storage.");
        } else {
            mostrarToast("Archivo eliminado");
        }

        await cargarArchivosDetalle(manual);

    } catch (error) {
        console.error("Error eliminando archivo:", error);
        mostrarError(error.message || "No fue posible eliminar el archivo.");

    } finally {
        operacionesArchivos.delete(clave);
    }
}

/* =========================================================
   DETALLE
   ========================================================= */

function abrirDetalle(id) {
    const manual = buscarManual(id);

    if (!manual) return;

    if (!puedeAccederDepartamento(manual.departamento_id)) {
        mostrarToast("Solo puedes abrir manuales de tu departamento");
        return;
    }

    manualActual = manual;

    elementos.detailTitle.textContent = manual.nombre;
    elementos.detailDepartment.textContent = nombreDepartamento(manual);
    elementos.detailDescription.textContent = manual.descripcion || "";

    elementos.detailMeta.innerHTML = `
        <span>${escaparHTML(manual.tipo || "Otro")}</span>
        <span class="status-badge ${claseEstado(manual.estado)}">
            ${escaparHTML(manual.estado)}
        </span>
        <span>Actualizado: ${formatearFecha(manual.actualizado_en)}</span>
        ${manual.responsable
            ? `<span>Responsable: ${escaparHTML(manual.responsable)}</span>`
            : ""}
    `;

    elementos.detailContentTab.innerHTML = `
        <div class="manual-content">
            ${manual.contenido
                ? escaparHTML(manual.contenido).replace(/\n/g, "<br>")
                : "<p>Este manual no tiene contenido registrado.</p>"}
        </div>

        ${manual.etiquetas?.length ? `
            <div class="manual-tags">
                ${manual.etiquetas.map(tag =>
                    `<span>${escaparHTML(tag)}</span>`
                ).join("")}
            </div>
        ` : ""}
    `;

    const contador = $("detailFileCount");
    if (contador) contador.textContent = "0";

    cargarArchivosDetalle(manual);

    const botonEditar = $("detailEditButton");

    if (botonEditar) {
        botonEditar.style.display =
            puedeGestionarDepartamento(manual.departamento_id) ? "" : "none";
    }

    cambiarPestanaDetalle("content");
    elementos.detailModal?.classList.add("active");

    manualesVistos(manual.id);
    configurarIconos();
}

function manualesVistos(id) {
    const recientes = leerLocal("manualHubRecientes");

    const nuevos = [
        id,
        ...recientes.filter(item => String(item) !== String(id))
    ].slice(0, 30);

    localStorage.setItem("manualHubRecientes", JSON.stringify(nuevos));
}

function editarManualActual() {
    if (!manualActual) return;

    const id = manualActual.id;

    elementos.detailModal?.classList.remove("active");

    abrirFormulario(id);
}

/* =========================================================
   ELIMINAR MANUAL
   ========================================================= */

async function eliminarManual(id) {
    if (eliminandoManual) return;

    const manual = buscarManual(id);

    if (!manual) return;

    if (!puedeGestionarDepartamento(manual.departamento_id)) {
        mostrarToast("No tienes permiso para eliminar este manual");
        return;
    }

    if (!confirm(`¿Deseas eliminar el manual "${manual.nombre}"?`)) {
        return;
    }

    eliminandoManual = true;

    try {
        const { error } = await supabaseClient
            .from("manuales")
            .update({
                activo: false,
                actualizado_en: new Date().toISOString(),
                actualizado_por: usuarioActual.id
            })
            .eq("id", id);

        if (error) throw error;

        mostrarToast("Manual eliminado");

        await cargarManuales();

    } catch (error) {
        console.error("Error eliminando manual:", error);
        mostrarError(error.message || "No fue posible eliminar el manual.");

    } finally {
        eliminandoManual = false;
    }
}

/* =========================================================
   SELECCIÓN DE ARCHIVOS
   ========================================================= */

function agregarArchivosPendientes(lista) {
    Array.from(lista || []).forEach(archivo => {
        if (!validarArchivo(archivo)) return;

        const repetido = archivosPendientes.some(a =>
            a.name === archivo.name &&
            a.size === archivo.size &&
            a.lastModified === archivo.lastModified
        );

        if (!repetido) archivosPendientes.push(archivo);
    });

    renderizarArchivosPendientes();
}

function configurarArchivos() {
    if (elementos.fileInput) {
        elementos.fileInput.addEventListener("change", () => {
            agregarArchivosPendientes(elementos.fileInput.files);
            elementos.fileInput.value = "";
        });
    }

    const zona = $("uploadZone");

    if (zona) {
        zona.addEventListener("click", evento => {
            if (evento.target.closest("label, input, button")) return;
            elementos.fileInput?.click();
        });

        zona.addEventListener("dragover", evento => {
            evento.preventDefault();
            zona.classList.add("dragging");
        });

        zona.addEventListener("dragleave", () => {
            zona.classList.remove("dragging");
        });

        zona.addEventListener("drop", evento => {
            evento.preventDefault();
            zona.classList.remove("dragging");
            agregarArchivosPendientes(evento.dataTransfer.files);
        });
    }
}

function renderizarArchivosPendientes() {
    const contenedor = elementos.attachmentList;

    if (!contenedor) return;

    contenedor.innerHTML = "";

    archivosPendientes.forEach((archivo, indice) => {
        const item = document.createElement("div");

        item.className = "attachment-item";

        item.innerHTML = `
            <div class="attachment-icon">
                <i data-lucide="file"></i>
            </div>
            <div class="attachment-info">
                <strong>${escaparHTML(archivo.name)}</strong>
                <small>${formatearTamano(archivo.size)}</small>
            </div>
            <button type="button" class="icon-button" title="Quitar archivo">
                <i data-lucide="x"></i>
            </button>
        `;

        item.querySelector("button").addEventListener("click", () => {
            archivosPendientes.splice(indice, 1);
            renderizarArchivosPendientes();
        });

        contenedor.appendChild(item);
    });

    configurarIconos();
}

function formatearTamano(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/* =========================================================
   PESTAÑAS DEL DETALLE
   ========================================================= */

function cambiarPestanaDetalle(nombre) {
    document.querySelectorAll(".detail-tab").forEach(tab => {
        tab.classList.toggle("active", tab.dataset.tab === nombre);
    });

    elementos.detailContentTab?.classList.toggle("hidden", nombre !== "content");
    elementos.detailFilesTab?.classList.toggle("hidden", nombre !== "files");
}

/* =========================================================
   IMPRESIÓN
   ========================================================= */

function imprimirManual() {
    if (!manualActual) return;

    if (!puedeAccederDepartamento(manualActual.departamento_id)) {
        mostrarToast("Solo puedes imprimir manuales de tu departamento");
        return;
    }

    const ventana = window.open("", "_blank");

    if (!ventana) {
        mostrarToast("Permite las ventanas emergentes para imprimir");
        return;
    }

    ventana.document.write(`
        <!DOCTYPE html>
        <html lang="es">
        <head>
            <meta charset="UTF-8">
            <title>${escaparHTML(manualActual.nombre)}</title>
            <style>
                body {
                    font-family: Arial, sans-serif;
                    padding: 40px;
                    color: #222;
                    line-height: 1.6;
                }
                h1 { color: #101c2d; }
                .meta { color: #666; margin-bottom: 25px; }
                .contenido { white-space: pre-wrap; }
            </style>
        </head>
        <body>
            <h1>${escaparHTML(manualActual.nombre)}</h1>
            <div class="meta">
                Departamento: ${escaparHTML(nombreDepartamento(manualActual))}<br>
                Tipo: ${escaparHTML(manualActual.tipo || "")}<br>
                Estado: ${escaparHTML(manualActual.estado || "")}
            </div>
            <p>${escaparHTML(manualActual.descripcion || "")}</p>
            <hr>
            <div class="contenido">${escaparHTML(manualActual.contenido || "")}</div>
        </body>
        </html>
    `);

    ventana.document.close();
    ventana.focus();
    ventana.print();
}

/* =========================================================
   EXPORTAR RESPALDO
   ========================================================= */

function exportarRespaldo() {
    // manuales ya contiene exclusivamente los documentos visibles.
    const respaldo = {
        fecha: new Date().toISOString(),
        sistema: "ManualHub Pro",
        departamentos: departamentosVisibles(),
        manuales: manuales.filter(manual =>
            puedeAccederDepartamento(manual.departamento_id)
        )
    };

    const archivo = new Blob(
        [JSON.stringify(respaldo, null, 2)],
        { type: "application/json" }
    );

    const url = URL.createObjectURL(archivo);
    const enlace = document.createElement("a");

    enlace.href = url;
    enlace.download =
        `ManualHub-Respaldo-${new Date().toISOString().slice(0, 10)}.json`;

    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();

    URL.revokeObjectURL(url);

    mostrarToast("Respaldo exportado");
}

/* =========================================================
   EVENTOS
   ========================================================= */

function configurarEventos() {
    document.querySelectorAll(".nav-link[data-page]")
        .forEach(boton => {
            boton.addEventListener("click", () => {
                if (boton.dataset.page === "library") {
                    limpiarFiltros();
                    filtrarManuales();
                }

                mostrarPagina(boton.dataset.page);
            });
        });

    document.querySelectorAll("[data-go-page]")
        .forEach(boton => {
            boton.addEventListener("click", () => {
                if (boton.dataset.goPage === "library") {
                    limpiarFiltros();
                    filtrarManuales();
                }

                mostrarPagina(boton.dataset.goPage);
            });
        });

    $("newManualDashboard")?.addEventListener(
        "click",
        () => abrirFormulario()
    );

    $("newManualLibrary")?.addEventListener(
        "click",
        () => abrirFormulario()
    );

    $("emptyCreateButton")?.addEventListener(
        "click",
        () => abrirFormulario()
    );

    $("closeModal")?.addEventListener("click", cerrarFormulario);
    $("cancelModal")?.addEventListener("click", cerrarFormulario);

    elementos.manualForm?.addEventListener("submit", guardarManual);

    $("closeDetail")?.addEventListener("click", () => {
        elementos.detailModal?.classList.remove("active");
    });

    $("detailEditButton")?.addEventListener("click", editarManualActual);
    $("detailPrintButton")?.addEventListener("click", imprimirManual);

    $("closePreview")?.addEventListener("click", () => {
        elementos.previewModal?.classList.remove("active");
        liberarPrevisualizacion();
    });

    document.querySelectorAll(".detail-tab").forEach(tab => {
        tab.addEventListener("click", () => {
            cambiarPestanaDetalle(tab.dataset.tab);
        });
    });

    elementos.searchInput?.addEventListener("input", filtrarManuales);
    elementos.departmentFilter?.addEventListener("change", filtrarManuales);
    elementos.typeFilter?.addEventListener("change", filtrarManuales);
    elementos.statusFilter?.addEventListener("change", filtrarManuales);
    elementos.sortFilter?.addEventListener("change", filtrarManuales);

    $("exportButton")?.addEventListener("click", exportarRespaldo);

    $("departmentToggle")?.addEventListener("click", () => {
        $("departmentMenu")?.classList.toggle("open");
    });

    elementos.mobileMenu?.addEventListener("click", abrirSidebarMovil);
    elementos.mobileOverlay?.addEventListener("click", cerrarSidebarMovil);

    configurarArchivos();

    $("helpButton")?.addEventListener("click", () => {
        mostrarToast(
            "El sistema de manuales: consulta la biblioteca para encontrar tus documentos."
        );
    });

    document.querySelectorAll(".modal-backdrop").forEach(modal => {
        modal.addEventListener("click", evento => {
            if (evento.target === modal) {
                modal.classList.remove("active");

                if (modal === elementos.previewModal) {
                    liberarPrevisualizacion();
                }
            }
        });
    });

    window.addEventListener("keydown", evento => {
        if (evento.key === "Escape") {
            document.querySelectorAll(".modal-backdrop").forEach(modal => {
                modal.classList.remove("active");
            });

            liberarPrevisualizacion();
            cerrarSidebarMovil();
        }
    });
}

/* =========================================================
   SIDEBAR MÓVIL
   ========================================================= */

function abrirSidebarMovil() {
    elementos.sidebar?.classList.add("open");
    elementos.mobileOverlay?.classList.add("active");
}

function cerrarSidebarMovil() {
    elementos.sidebar?.classList.remove("open");
    elementos.mobileOverlay?.classList.remove("active");
}

/* =========================================================
   BLOQUEAR SISTEMA
   ========================================================= */

function bloquearSistema() {
    const contenido = document.querySelector(".main-content");

    if (!contenido) return;

    contenido.innerHTML = `
        <div style="
            min-height:80vh;
            display:flex;
            align-items:center;
            justify-content:center;
            padding:30px;
            text-align:center;
        ">
            <div>
                <h2>Acceso no autorizado</h2>
                <p>Inicia sesión con tu cuenta para utilizar el sistema de manuales.</p>
            </div>
        </div>
    `;
}

/* =========================================================
   UTILIDADES
   ========================================================= */

function escaparHTML(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, caracter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[caracter]);
}

function formatearFecha(fecha) {
    if (!fecha) return "Sin fecha";

    const valor = new Date(fecha);

    if (Number.isNaN(valor.getTime())) {
        return "Sin fecha";
    }

    return new Intl.DateTimeFormat("es-GT", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    }).format(valor);
}

function mensajeVacio(mensaje) {
    return `<p class="empty-message">${escaparHTML(mensaje)}</p>`;
}

function mostrarToast(mensaje) {
    if (!elementos.toast || !elementos.toastMessage) {
        console.warn(mensaje);
        return;
    }

    elementos.toastMessage.textContent = mensaje;
    elementos.toast.classList.add("show");

    clearTimeout(window.manualHubToastTimer);

    window.manualHubToastTimer = setTimeout(() => {
        elementos.toast.classList.remove("show");
    }, 3500);
}

function mostrarError(mensaje) {
    console.error(mensaje);
    mostrarToast(mensaje);
}

function configurarIconos() {
    if (window.lucide) {
        window.lucide.createIcons();
    }
}

/* =========================================================
   RECARGA MANUAL
   ========================================================= */

window.recargarManualHub = async function () {
    try {
        const { data, error } = await supabaseClient.auth.getSession();

        if (error) throw error;

        if (!data.session) {
            throw new Error(
                "La sesión de WEBCORP BUSINESS ya no está activa."
            );
        }

        usuarioActual = data.session.user;

        await cargarPermisoUsuario();
        await cargarDepartamentos();
        await cargarManuales();

        actualizarInterfazUsuario();

        mostrarToast("Información actualizada");

    } catch (error) {
        console.error("Error recargando el sistema de manuales:", error);

        mostrarError(
            error.message || "No fue posible actualizar la información."
        );
    }
};
