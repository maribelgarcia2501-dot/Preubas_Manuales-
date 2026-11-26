
"use strict";

/* =========================================================
   MANUALHUB PRO
   GESTIÓN INDEPENDIENTE DE ARCHIVOS
   ========================================================= */

const ARCHIVOS_CONFIG = {
    bucket: "manuales",
    tiempoUrl: 3600
};

/* =========================================================
   OBTENER URL DEL ARCHIVO
   ========================================================= */

async function obtenerUrlArchivo(archivo, descargar = false) {
    const opciones = descargar
        ? { download: archivo.nombre }
        : undefined;

    const { data, error } = await supabaseClient.storage
        .from(ARCHIVOS_CONFIG.bucket)
        .createSignedUrl(
            archivo.ruta,
            ARCHIVOS_CONFIG.tiempoUrl,
            opciones
        );

    if (error) throw error;

    return data.signedUrl;
}

/* =========================================================
   DESCARGAR ARCHIVOS
   ========================================================= */

async function descargarArchivo(archivo) {
    try {
        mostrarToast("Preparando descarga...");

        const url = await obtenerUrlArchivo(archivo, true);
        const respuesta = await fetch(url);

        if (!respuesta.ok) {
            throw new Error(
                `Error al descargar el archivo: ${respuesta.status}`
            );
        }

        const blob = await respuesta.blob();
        const urlTemporal = URL.createObjectURL(blob);

        const enlace = document.createElement("a");

        enlace.href = urlTemporal;
        enlace.download = archivo.nombre || "documento";
        enlace.style.display = "none";

        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();

        setTimeout(() => {
            URL.revokeObjectURL(urlTemporal);
        }, 3000);

        mostrarToast("Descarga iniciada correctamente");

    } catch (error) {
        console.error("Error descargando archivo:", error);

        mostrarError(
            error.message || "No fue posible descargar el archivo."
        );
    }
}

/* =========================================================
   PREVISUALIZAR ARCHIVOS
   ========================================================= */

async function previsualizarArchivo(archivo) {
    try {
        mostrarToast("Abriendo documento...");

        const url = await obtenerUrlArchivo(archivo);

        const tipo = String(archivo.tipo || "").toLowerCase();
        const nombre = String(archivo.nombre || "").toLowerCase();

        const extension = nombre.includes(".")
            ? nombre.split(".").pop()
            : "";

        const titulo = $("previewTitle");
        const cuerpo = $("previewBody");
        const modal = $("previewModal");

        if (!titulo || !cuerpo || !modal) {
            throw new Error("No se encontraron los elementos de previsualización.");
        }

        titulo.textContent = archivo.nombre;
        cuerpo.innerHTML = "";

        const imagenes = [
            "jpg", "jpeg", "png", "gif", "webp", "bmp", "svg"
        ];

        const excel = [
            "xlsx", "xls", "xlsm", "xlsb", "csv"
        ];

        const word = [
            "doc", "docx", "odt"
        ];

        const powerpoint = [
            "ppt", "pptx", "pps", "ppsx"
        ];

        const esImagen =
            tipo.startsWith("image/") ||
            imagenes.includes(extension);

        const esPDF =
            tipo === "application/pdf" ||
            extension === "pdf";

        const esOffice =
            excel.includes(extension) ||
            word.includes(extension) ||
            powerpoint.includes(extension);

        const esVideo = tipo.startsWith("video/");

        const esTexto = [
            "txt", "log", "json", "xml"
        ].includes(extension);

        /* IMÁGENES */

        if (esImagen) {
            const img = document.createElement("img");

            img.src = url;
            img.alt = archivo.nombre;
            img.style.maxWidth = "100%";
            img.style.maxHeight = "75vh";
            img.style.display = "block";
            img.style.margin = "auto";
            img.style.objectFit = "contain";

            cuerpo.appendChild(img);
        }

        /* PDF */

        else if (esPDF) {
            const frame = document.createElement("iframe");

            frame.src = url;
            frame.title = archivo.nombre;
            frame.style.width = "100%";
            frame.style.height = "75vh";
            frame.style.border = "0";

            cuerpo.appendChild(frame);
        }

        /* EXCEL, WORD Y POWERPOINT */

        else if (esOffice) {
            const aviso = document.createElement("p");

            aviso.textContent =
                "Vista previa mediante Microsoft Office Online.";

            aviso.style.textAlign = "center";
            aviso.style.padding = "10px";

            const frame = document.createElement("iframe");

            frame.src =
                "https://view.officeapps.live.com/op/embed.aspx?src=" +
                encodeURIComponent(url);

            frame.title = archivo.nombre;
            frame.style.width = "100%";
            frame.style.height = "70vh";
            frame.style.minHeight = "500px";
            frame.style.border = "0";

            cuerpo.appendChild(aviso);
            cuerpo.appendChild(frame);
        }

        /* VIDEO */

        else if (esVideo) {
            const video = document.createElement("video");

            video.src = url;
            video.controls = true;
            video.style.width = "100%";
            video.style.maxHeight = "75vh";

            cuerpo.appendChild(video);
        }

        /* TEXTO */

        else if (esTexto) {
            const respuesta = await fetch(url);

            if (!respuesta.ok) {
                throw new Error("No se pudo leer el documento.");
            }

            const contenido = await respuesta.text();
            const pre = document.createElement("pre");

            pre.textContent = contenido;
            pre.style.whiteSpace = "pre-wrap";
            pre.style.overflow = "auto";
            pre.style.padding = "20px";
            pre.style.maxHeight = "70vh";

            cuerpo.appendChild(pre);
        }

        /* OTROS FORMATOS */

        else {
            const contenedor = document.createElement("div");

            contenedor.style.padding = "30px";
            contenedor.style.textAlign = "center";

            const tituloMensaje = document.createElement("h3");
            tituloMensaje.textContent = "Vista previa no disponible";

            const texto = document.createElement("p");
            texto.textContent =
                "Puedes descargar este archivo para abrirlo en tu equipo.";

            const boton = document.createElement("button");

            boton.type = "button";
            boton.className = "text-button";
            boton.textContent = "Descargar documento";

            boton.addEventListener("click", () => {
                descargarArchivo(archivo);
            });

            contenedor.append(
                tituloMensaje,
                texto,
                boton
            );

            cuerpo.appendChild(contenedor);
        }

        modal.classList.add("active");

    } catch (error) {
        console.error("Error previsualizando archivo:", error);

        mostrarError(
            error.message || "No fue posible abrir el documento."
        );
    }
}

/* =========================================================
   CERRAR PREVISUALIZACIÓN
   ========================================================= */

function cerrarPrevisualizacion() {
    $("previewModal")?.classList.remove("active");

    const cuerpo = $("previewBody");

    if (cuerpo) {
        cuerpo.innerHTML = "";
    }
}
