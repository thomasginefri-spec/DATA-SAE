// AutoCompare - Interactive functionality with CSV database integration
// Chart.js is loaded via CDN in the HTML file

const imageCache = {}

// Capitalize first letter of each word for Wikipedia title format
function toTitleCase(str) {
  return str.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
}

// Get the first real photo from a Wikipedia page using prop=pageimages (original image, not thumbnail of random section)
async function fetchWikiPageImage(lang, title) {
  try {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&origin=*&format=json&prop=pageimages&piprop=original&titles=${encodeURIComponent(title)}`
    const res = await fetch(url)
    const data = await res.json()
    const pages = data.query.pages
    const page = pages[Object.keys(pages)[0]]
    if (page && page.original && page.original.source) {
      return page.original.source
    }
  } catch (e) { /* ignore */ }
  return null
}

// Search Wikipedia, find the best page about this car, return its main image
async function searchWikiPage(lang, query) {
  try {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&origin=*&format=json&list=search&srsearch=${encodeURIComponent(query)}&srnamespace=0&srlimit=3`
    const res = await fetch(url)
    const data = await res.json()
    const results = data.query.search
    if (!results || results.length === 0) return null
    for (const result of results) {
      const img = await fetchWikiPageImage(lang, result.title)
      if (img) return img
    }
  } catch (e) { /* ignore */ }
  return null
}

async function getCarImage(brand, model) {
  const cacheKey = `${brand} ${model}`
  if (imageCache[cacheKey] !== undefined) return imageCache[cacheKey]

  // Clean and format names for Wikipedia (FERRARI -> Ferrari, SF90 STRADALE -> Sf90 Stradale)
  const cleanBrand = toTitleCase(brand.trim())
  const cleanModel = toTitleCase(model.replace(/\s*\(.*?\)\s*/g, '').trim())

  // 1) Direct page title: "Ferrari SF90 Stradale" then just "SF90 Stradale"
  for (const lang of ["en", "fr"]) {
    const img = await fetchWikiPageImage(lang, `${cleanBrand} ${cleanModel}`)
    if (img) { imageCache[cacheKey] = img; return img }
  }
  for (const lang of ["en", "fr"]) {
    const img = await fetchWikiPageImage(lang, cleanModel)
    if (img) { imageCache[cacheKey] = img; return img }
  }

  // 2) Search: "Ferrari SF90 Stradale car"
  for (const lang of ["en", "fr"]) {
    const img = await searchWikiPage(lang, `${cleanBrand} ${cleanModel} car`)
    if (img) { imageCache[cacheKey] = img; return img }
  }

  imageCache[cacheKey] = null
  return null
}

const carSvgPlaceholder = `<svg class="w-16 h-16 text-zinc-700" fill="currentColor" viewBox="0 0 24 24"><path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/></svg>`

async function loadCarImages(containerSelector) {
  const imageContainers = document.querySelectorAll(`${containerSelector} [data-car-brand]`)
  
  const promises = Array.from(imageContainers).map(async (container) => {
    const brand = container.dataset.carBrand
    const model = container.dataset.carModel
    const imageUrl = await getCarImage(brand, model)
    
    if (imageUrl) {
      const img = document.createElement("img")
      img.src = imageUrl
      img.alt = `${brand} ${model}`
      img.style.width = "100%"
      img.style.height = "100%"
      img.style.objectFit = "cover"
      img.crossOrigin = "anonymous"
      img.loading = "lazy"
      img.onerror = () => {
        container.innerHTML = carSvgPlaceholder
      }
      container.innerHTML = ""
      container.appendChild(img)
    } else {
      container.innerHTML = carSvgPlaceholder
    }
  })

  await Promise.allSettled(promises)
}

async function loadSingleCarImage(brand, model) {
  const imageUrl = await getCarImage(brand, model)
  return imageUrl
}

let carsDatabase = []
let selectedCars = []
let filteredCars = []
let currentPage = 1
const carsPerPage = 12

const Papa = window.Papa

function convertToEuro(priceString) {
  const usdPrice = Number.parseFloat(priceString.replace(/[^0-9.-]+/g, ""))
  if (!usdPrice || usdPrice === 0) return "N/A"

  const eurPrice = usdPrice * 0.92
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(eurPrice)
}

async function loadCarsDatabase() {
  try {
    const response = await fetch("Cars Datasets 2025.csv")
    const csvText = await response.text()

    const results = Papa.parse(csvText, {
      header: true,
      skipEmptyLines: true,
    })

    carsDatabase = results.data.map((car) => ({
      ...car,
      "Company Names": car["Company Names"] ? car["Company Names"].trim() : "",
      "Cars Names": car["Cars Names"] ? car["Cars Names"].trim() : "",
    }))
    filteredCars = [...carsDatabase]
    console.log("[v0] Loaded", carsDatabase.length, "cars from database")
    initializeApp()
  } catch (error) {
    console.error("[v0] Error loading cars database:", error)
    document.getElementById("carGrid").innerHTML = `
      <div class="col-span-full text-center py-12">
        <p class="text-red-500 text-xl">Erreur lors du chargement de la base de données</p>
      </div>
    `
  }
}

function initializeApp() {
  populateFilters()
  displayCars()
  displayFeaturedCars()
  setupEventListeners()
  updateStats()
  createCharts()
  setupAnalysisModals()
}

function populateFilters() {
  const brandFilter = document.getElementById("brandFilter")
  const modelFilter = document.getElementById("modelFilter")

  if (brandFilter) {
    const uniqueBrands = [...new Set(carsDatabase.map((car) => car["Company Names"]))].sort()
    brandFilter.innerHTML =
      '<option value="">Toutes les marques</option>' +
      uniqueBrands.map((brand) => `<option value="${brand}">${brand}</option>`).join("")
  }

  if (modelFilter) {
    const uniqueModels = [...new Set(carsDatabase.map((car) => car["Cars Names"]))].sort()
    modelFilter.innerHTML =
      '<option value="">Tous les modèles</option>' +
      uniqueModels.map((model) => `<option value="${model}">${model}</option>`).join("")
  }
}

function updateModelFilter(selectedBrand) {
  const modelFilter = document.getElementById("modelFilter")
  if (!modelFilter) return

  if (!selectedBrand) {
    const uniqueModels = [...new Set(carsDatabase.map((car) => car["Cars Names"]))].sort()
    modelFilter.innerHTML =
      '<option value="">Tous les modèles</option>' +
      uniqueModels.map((model) => `<option value="${model}">${model}</option>`).join("")
  } else {
    const modelsForBrand = [
      ...new Set(carsDatabase.filter((car) => car["Company Names"] === selectedBrand).map((car) => car["Cars Names"])),
    ].sort()
    modelFilter.innerHTML =
      '<option value="">Tous les modèles</option>' +
      modelsForBrand.map((model) => `<option value="${model}">${model}</option>`).join("")
  }

  modelFilter.value = ""
}

function displayCars() {
  const carGrid = document.getElementById("carGrid")
  if (!carGrid) return

  const startIndex = (currentPage - 1) * carsPerPage
  const endIndex = startIndex + carsPerPage
  const displayedCars = filteredCars.slice(startIndex, endIndex)

  if (displayedCars.length === 0) {
    carGrid.innerHTML = `
      <div class="col-span-full text-center py-12">
        <p class="text-zinc-400 text-xl">Aucun véhicule trouvé</p>
      </div>
    `
    updatePagination()
    updateResultsCount()
    return
  }

  carGrid.innerHTML = displayedCars
    .map((car) => {
      const carId = car["Company Names"] + " " + car["Cars Names"]
      const isSelected = selectedCars.some((c) => c["Company Names"] + " " + c["Cars Names"] === carId)

      return `
        <div class="bg-zinc-900 border ${isSelected ? "border-orange-500" : "border-zinc-800"} rounded-2xl p-6 hover:border-orange-500 transition cursor-pointer car-card" data-car='${JSON.stringify(car).replace(/'/g, "&#39;")}'>
            <div class="aspect-video bg-zinc-800 rounded-xl mb-4 flex items-center justify-center overflow-hidden" data-car-brand="${car["Company Names"]}" data-car-model="${car["Cars Names"]}">
                <svg class="w-16 h-16 text-zinc-700 animate-pulse" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/>
                </svg>
            </div>
            <div class="mb-2">
                <span class="text-orange-500 text-sm font-semibold">${car["Company Names"]}</span>
            </div>
            <h3 class="text-xl font-bold mb-3">${car["Cars Names"]}</h3>
            <div class="space-y-2 mb-4 text-sm">
                <div class="flex justify-between">
                    <span class="text-zinc-400">Puissance:</span>
                    <span class="text-white font-semibold">${car.HorsePower}</span>
                </div>
                <div class="flex justify-between">
                    <span class="text-zinc-400">Vitesse max:</span>
                    <span class="text-white font-semibold">${car["Total Speed"]}</span>
                </div>
                <div class="flex justify-between">
                    <span class="text-zinc-400">0-100 km/h:</span>
                    <span class="text-orange-500 font-semibold">${car["Performance(0 - 100 )KM/H"]}</span>
                </div>
                <div class="flex justify-between">
                    <span class="text-zinc-400">Carburant:</span>
                    <span class="text-white font-semibold">${car["Fuel Types"]}</span>
                </div>
                <div class="flex justify-between">
                    <span class="text-zinc-400">Moteur:</span>
                    <span class="text-white font-semibold">${car.Engines}</span>
                </div>
            </div>
            <div class="text-2xl font-bold text-orange-500 mb-4">${convertToEuro(car["Cars Prices"])}</div>
            <button class="select-button w-full py-3 ${isSelected ? "bg-orange-500" : "bg-zinc-800"} hover:bg-orange-500 rounded-lg font-semibold transition">
                ${isSelected ? "Sélectionné ✓" : "Sélectionner"}
            </button>
        </div>
        `
    })
    .join("")

  setupCarSelection()
  setupCarDetailView()
  updatePagination()
  updateResultsCount()

  // Asynchronously load Wikipedia images for displayed cars
  loadCarImages("#carGrid")
}

function updatePagination() {
  const totalPages = Math.ceil(filteredCars.length / carsPerPage)
  const paginationTop = document.getElementById("paginationTop")
  const paginationBottom = document.getElementById("paginationBottom")

  if (totalPages <= 1) {
    paginationTop.innerHTML = ""
    paginationBottom.innerHTML = ""
    return
  }

  let paginationHTML = ""

  paginationHTML += `
    <button onclick="changePage(${currentPage - 1})" 
      ${currentPage === 1 ? "disabled" : ""}
      class="px-4 py-2 bg-zinc-800 hover:bg-orange-500 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed">
      ← Précédent
    </button>
  `

  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || (i >= currentPage - 2 && i <= currentPage + 2)) {
      paginationHTML += `
        <button onclick="changePage(${i})" 
          class="px-4 py-2 ${i === currentPage ? "bg-orange-500" : "bg-zinc-800 hover:bg-orange-500"} rounded-lg transition">
          ${i}
        </button>
      `
    } else if (i === currentPage - 3 || i === currentPage + 3) {
      paginationHTML += `<span class="px-2 text-zinc-400">...</span>`
    }
  }

  paginationHTML += `
    <button onclick="changePage(${currentPage + 1})" 
      ${currentPage === totalPages ? "disabled" : ""}
      class="px-4 py-2 bg-zinc-800 hover:bg-orange-500 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed">
      Suivant →
    </button>
  `

  paginationTop.innerHTML = paginationHTML
  paginationBottom.innerHTML = paginationHTML
}

function changePage(page) {
  const totalPages = Math.ceil(filteredCars.length / carsPerPage)
  if (page < 1 || page > totalPages) return

  currentPage = page
  displayCars()

  document.getElementById("comparaison").scrollIntoView({ behavior: "smooth" })
}

function updateResultsCount() {
  const resultsCount = document.getElementById("resultsCount")
  if (resultsCount) {
    const start = (currentPage - 1) * carsPerPage + 1
    const end = Math.min(currentPage * carsPerPage, filteredCars.length)
    resultsCount.textContent = `Affichage ${start}-${end} sur ${filteredCars.length} véhicules`
  }
}

function displayFeaturedCars() {
  const featuredGrid = document.getElementById("featuredGrid")
  if (!featuredGrid) return

  const sortedByPower = [...carsDatabase]
    .sort((a, b) => {
      const powerA = Number.parseInt(a.HorsePower) || 0
      const powerB = Number.parseInt(b.HorsePower) || 0
      return powerB - powerA
    })
    .slice(0, 4)

  featuredGrid.innerHTML = sortedByPower
    .map(
      (car, index) => `
        <div class="bg-zinc-900 rounded-2xl overflow-hidden border border-zinc-800 hover:border-orange-500 transition group">
            <div class="aspect-video bg-zinc-800 overflow-hidden flex items-center justify-center" data-car-brand="${car["Company Names"]}" data-car-model="${car["Cars Names"]}">
                <svg class="w-24 h-24 text-zinc-700 group-hover:text-zinc-600 transition animate-pulse" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/>
                </svg>
            </div>
            <div class="p-8">
                <div class="flex justify-between items-start mb-4">
                    <div>
                        <span class="text-orange-500 text-sm font-semibold">${car["Company Names"]}</span>
                        <h3 class="text-3xl font-bold mb-2">${car["Cars Names"]}</h3>
                        <p class="text-zinc-400">${car["Fuel Types"]} - ${car.Engines}</p>
                    </div>
                    <span class="px-4 py-2 bg-orange-500/10 text-orange-500 rounded-full text-sm font-semibold">Top ${index + 1}</span>
                </div>
                <div class="grid grid-cols-3 gap-4 mb-6">
                    <div>
                        <div class="text-2xl font-bold text-orange-500">${car["Performance(0 - 100 )KM/H"]}</div>
                        <div class="text-sm text-zinc-400">0-100 km/h</div>
                    </div>
                    <div>
                        <div class="text-2xl font-bold text-orange-500">${car["Total Speed"]}</div>
                        <div class="text-sm text-zinc-400">Vitesse max</div>
                    </div>
                    <div>
                        <div class="text-2xl font-bold text-orange-500">${car.HorsePower}</div>
                        <div class="text-sm text-zinc-400">Puissance</div>
                    </div>
                </div>
                <div class="text-xl font-bold text-orange-500 mb-4">${convertToEuro(car["Cars Prices"])}</div>
            </div>
        </div>
    `,
    )
    .join("")

  // Asynchronously load Wikipedia images for featured cars
  loadCarImages("#featuredGrid")
}

function setupCarSelection() {
  const carCards = document.querySelectorAll(".car-card")

  carCards.forEach((card) => {
    const selectButton = card.querySelector(".select-button")
    const carData = JSON.parse(card.dataset.car)

    card.addEventListener("click", (e) => {
      if (e.target.closest(".select-button")) return
      showCarDetail(carData)
    })

    selectButton.addEventListener("click", (e) => {
      e.stopPropagation()

      const carId = carData["Company Names"] + " " + carData["Cars Names"]
      const isSelected = selectedCars.some((c) => c["Company Names"] + " " + c["Cars Names"] === carId)

      if (isSelected) {
        card.classList.remove("border-orange-500")
        card.classList.add("border-zinc-800")
        selectButton.textContent = "Sélectionner"
        selectButton.classList.remove("bg-orange-500")
        selectButton.classList.add("bg-zinc-800")
        selectedCars = selectedCars.filter((c) => c["Company Names"] + " " + c["Cars Names"] !== carId)
      } else {
        if (selectedCars.length < 3) {
          card.classList.add("border-orange-500")
          card.classList.remove("border-zinc-800")
          selectButton.textContent = "Sélectionné ✓"
          selectButton.classList.add("bg-orange-500")
          selectButton.classList.remove("bg-zinc-800")
          selectedCars.push(carData)
        } else {
          alert("Vous pouvez sélectionner un maximum de 3 véhicules")
        }
      }

      updateSelectedCount()
    })
  })
}

function updateSelectedCount() {
  const selectedCount = document.getElementById("selectedCount")
  if (selectedCount) {
    selectedCount.textContent = selectedCars.length
  }
}

function setupEventListeners() {
  const searchInput = document.getElementById("searchInput")
  if (searchInput) {
    searchInput.addEventListener("input", filterCars)
  }

  const brandFilter = document.getElementById("brandFilter")
  if (brandFilter) {
    brandFilter.addEventListener("change", (e) => {
      updateModelFilter(e.target.value)
      filterCars()
    })
  }

  const modelFilter = document.getElementById("modelFilter")
  if (modelFilter) {
    modelFilter.addEventListener("change", filterCars)
  }

  const sortBy = document.getElementById("sortBy")
  if (sortBy) {
    sortBy.addEventListener("change", filterCars)
  }

  const clearFilters = document.getElementById("clearFilters")
  if (clearFilters) {
    clearFilters.addEventListener("click", () => {
      document.getElementById("searchInput").value = ""
      document.getElementById("brandFilter").value = ""
      document.getElementById("modelFilter").value = ""
      document.getElementById("sortBy").value = "price-asc"
      updateModelFilter("")

      selectedCars = []
      updateSelectedCount()

      filterCars()
    })
  }

  const compareButton = document.getElementById("compareButton")
  if (compareButton) {
    compareButton.addEventListener("click", showComparison)
  }

  const closeModal = document.getElementById("closeModal")
  if (closeModal) {
    closeModal.addEventListener("click", () => {
      document.getElementById("comparisonModal").classList.add("hidden")
    })
  }
}

function filterCars() {
  const searchTerm = document.getElementById("searchInput").value.toLowerCase()
  const brandFilter = document.getElementById("brandFilter").value
  const modelFilter = document.getElementById("modelFilter").value
  const sortBy = document.getElementById("sortBy").value

  filteredCars = carsDatabase.filter((car) => {
    const matchesSearch =
      car["Company Names"].toLowerCase().includes(searchTerm) || car["Cars Names"].toLowerCase().includes(searchTerm)

    const matchesBrand = !brandFilter || car["Company Names"].trim() === brandFilter.trim()
    const matchesModel = !modelFilter || car["Cars Names"].trim() === modelFilter.trim()

    return matchesSearch && matchesBrand && matchesModel
  })

  filteredCars.sort((a, b) => {
    switch (sortBy) {
      case "price-asc":
        return (
          Number.parseFloat(a["Cars Prices"].replace(/[^0-9.-]+/g, "")) -
          Number.parseFloat(b["Cars Prices"].replace(/[^0-9.-]+/g, ""))
        )
      case "price-desc":
        return (
          Number.parseFloat(b["Cars Prices"].replace(/[^0-9.-]+/g, "")) -
          Number.parseFloat(a["Cars Prices"].replace(/[^0-9.-]+/g, ""))
        )
      case "power":
        return Number.parseInt(b.HorsePower) - Number.parseInt(a.HorsePower)
      case "speed":
        return Number.parseInt(b["Total Speed"]) - Number.parseInt(a["Total Speed"])
      default:
        return (
          Number.parseFloat(a["Cars Prices"].replace(/[^0-9.-]+/g, "")) -
          Number.parseFloat(b["Cars Prices"].replace(/[^0-9.-]+/g, ""))
        )
    }
  })

  currentPage = 1
  displayCars()
}

function showComparison() {
  if (selectedCars.length < 2) {
    alert("Veuillez sélectionner au moins 2 véhicules pour les comparer")
    return
  }

  const modal = document.getElementById("comparisonModal")
  const content = document.getElementById("comparisonContent")

  const comparisonHTML = `
        <table class="w-full text-left">
            <thead>
                <tr class="border-b border-zinc-800">
                    <th class="py-4 px-4 font-semibold text-zinc-400">Caractéristique</th>
                    ${selectedCars.map((car) => `<th class="py-4 px-4 font-semibold">${car["Cars Names"]}</th>`).join("")}
                </tr>
            </thead>
            <tbody>
                <tr class="border-b border-zinc-800">
                    <td class="py-4 px-4 text-zinc-400">Photo</td>
                    ${selectedCars.map((car) => `<td class="py-4 px-4"><div class="w-40 h-24 bg-zinc-800 rounded-lg overflow-hidden flex items-center justify-center" data-car-brand="${car["Company Names"]}" data-car-model="${car["Cars Names"]}"><svg class="w-10 h-10 text-zinc-700 animate-pulse" fill="currentColor" viewBox="0 0 24 24"><path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/></svg></div></td>`).join("")}
                </tr>
                <tr class="border-b border-zinc-800">
                    <td class="py-4 px-4 text-zinc-400">Marque</td>
                    ${selectedCars.map((car) => `<td class="py-4 px-4">${car["Company Names"]}</td>`).join("")}
                </tr>
                <tr class="border-b border-zinc-800">
                    <td class="py-4 px-4 text-zinc-400">Prix</td>
                    ${selectedCars.map((car) => `<td class="py-4 px-4 text-orange-500 font-bold">${convertToEuro(car["Cars Prices"])}</td>`).join("")}
                </tr>
                <tr class="border-b border-zinc-800">
                    <td class="py-4 px-4 text-zinc-400">Moteur</td>
                    ${selectedCars.map((car) => `<td class="py-4 px-4">${car.Engines}</td>`).join("")}
                </tr>
                <tr class="border-b border-zinc-800">
                    <td class="py-4 px-4 text-zinc-400">Cylindrée/Batterie</td>
                    ${selectedCars.map((car) => `<td class="py-4 px-4">${car["CC/Battery Capacity"]}</td>`).join("")}
                </tr>
                <tr class="border-b border-zinc-800">
                    <td class="py-4 px-4 text-zinc-400">Puissance</td>
                    ${selectedCars.map((car) => `<td class="py-4 px-4 font-semibold">${car.HorsePower}</td>`).join("")}
                </tr>
                <tr class="border-b border-zinc-800">
                    <td class="py-4 px-4 text-zinc-400">Couple</td>
                    ${selectedCars.map((car) => `<td class="py-4 px-4">${car.Torque}</td>`).join("")}
                </tr>
                <tr class="border-b border-zinc-800">
                    <td class="py-4 px-4 text-zinc-400">Vitesse maximale</td>
                    ${selectedCars.map((car) => `<td class="py-4 px-4">${car["Total Speed"]}</td>`).join("")}
                </tr>
                <tr class="border-b border-zinc-800">
                    <td class="py-4 px-4 text-zinc-400">0-100 km/h</td>
                    ${selectedCars.map((car) => `<td class="py-4 px-4 font-semibold">${car["Performance(0 - 100 )KM/H"]}</td>`).join("")}
                </tr>
                <tr class="border-b border-zinc-800">
                    <td class="py-4 px-4 text-zinc-400">Type de carburant</td>
                    ${selectedCars.map((car) => `<td class="py-4 px-4">${car["Fuel Types"]}</td>`).join("")}
                </tr>
                <tr class="border-b border-zinc-800">
                    <td class="py-4 px-4 text-zinc-400">Places</td>
                    ${selectedCars.map((car) => `<td class="py-4 px-4">${car.Seats}</td>`).join("")}
                </tr>
            </tbody>
        </table>
    `

  content.innerHTML = comparisonHTML
  modal.classList.remove("hidden")

  // Load Wikipedia images for comparison modal
  loadCarImages("#comparisonContent")
}

function updateStats() {
  const totalCars = carsDatabase.length
  const uniqueBrands = [...new Set(carsDatabase.map((car) => car["Company Names"]))].length

  const statsElements = document.querySelectorAll(".text-3xl.font-bold.text-orange-500")
  if (statsElements[0]) statsElements[0].textContent = totalCars + "+"
  if (statsElements[1]) statsElements[1].textContent = uniqueBrands + "+"
}

function setupAnalysisModals() {
  const analysisData = {
    motorisation: {
      title: "Motorisation & Puissance",
      category: "Performance",
      content: `
        <div class="space-y-6">
          <div>
            <h4 class="text-xl font-bold text-orange-500 mb-3">Architecture Moteur</h4>
            <p class="text-zinc-300 leading-relaxed mb-4">
              Les moteurs modernes se déclinent en plusieurs architectures, chacune offrant des caractéristiques uniques. 
              Les moteurs thermiques classiques (essence, diesel) utilisent la combustion interne pour convertir l'énergie 
              chimique du carburant en énergie mécanique.
            </p>
          </div>
        </div>
      `,
    },
    batterie: {
      title: "Batterie & Recharge",
      category: "Autonomie",
      content: `<div class="space-y-6"><p class="text-zinc-300">Informations sur les batteries et la recharge.</p></div>`,
    },
    chassis: {
      title: "Châssis & Suspension",
      category: "Dynamique",
      content: `<div class="space-y-6"><p class="text-zinc-300">Informations sur le châssis et la suspension.</p></div>`,
    },
    securite: {
      title: "Équipements de Sécurité",
      category: "Sécurité",
      content: `<div class="space-y-6"><p class="text-zinc-300">Informations sur la sécurité.</p></div>`,
    },
    habitabilite: {
      title: "Habitabilité & Ergonomie",
      category: "Confort",
      content: `<div class="space-y-6"><p class="text-zinc-300">Informations sur l'habitabilité.</p></div>`,
    },
    technologie: {
      title: "Technologies Embarquées",
      category: "Innovation",
      content: `<div class="space-y-6"><p class="text-zinc-300">Informations sur les technologies.</p></div>`,
    },
  }

  document.querySelectorAll("#analyse a").forEach((link, index) => {
    link.addEventListener("click", (e) => {
      e.preventDefault()
      const analysisKeys = Object.keys(analysisData)
      const analysis = analysisData[analysisKeys[index]]
      if (analysis) {
        showAnalysisModal(analysis)
      }
    })
  })
}

function showAnalysisModal(analysis) {
  let modal = document.getElementById("analysisModal")

  if (!modal) {
    modal = document.createElement("div")
    modal.id = "analysisModal"
    modal.className = "fixed inset-0 bg-black/80 backdrop-blur-sm z-50 overflow-y-auto hidden"
    document.body.appendChild(modal)
  }

  modal.innerHTML = `
    <div class="min-h-screen px-4 py-8">
      <div class="max-w-4xl mx-auto bg-zinc-900 rounded-2xl border border-zinc-800 p-8">
        <div class="flex justify-between items-start mb-6">
          <div>
            <span class="text-orange-500 text-sm font-semibold uppercase tracking-wider">${analysis.category}</span>
            <h3 class="text-3xl font-bold mt-2">${analysis.title}</h3>
          </div>
          <button onclick="closeAnalysisModal()" class="text-zinc-400 hover:text-white transition">
            <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>
        <div class="prose prose-invert max-w-none">
          ${analysis.content}
        </div>
      </div>
    </div>
  `

  modal.classList.remove("hidden")
  document.body.style.overflow = "hidden"
}

window.closeAnalysisModal = () => {
  const modal = document.getElementById("analysisModal")
  if (modal) {
    modal.classList.add("hidden")
    document.body.style.overflow = ""
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadCarsDatabase()

  const mobileMenuButton = document.querySelector(".md\\:hidden button")
  const mobileMenu = document.createElement("div")
  mobileMenu.className = "fixed inset-0 bg-zinc-950 z-40 hidden"
  mobileMenu.innerHTML = `
        <div class="flex flex-col items-center justify-center h-full gap-8 text-2xl">
            <a href="#comparaison" class="text-zinc-400 hover:text-white transition">Comparaison</a>
            <a href="#analyse" class="text-zinc-400 hover:text-white transition">Analyse Technique</a>
            <a href="#vehicules" class="text-zinc-400 hover:text-white transition">Véhicules</a>
            <a href="#contact" class="px-8 py-4 bg-orange-500 hover:bg-orange-600 rounded-full transition font-medium">Contact</a>
        </div>
    `

  if (mobileMenuButton) {
    document.body.appendChild(mobileMenu)
    mobileMenuButton.addEventListener("click", () => {
      mobileMenu.classList.toggle("hidden")
    })
    mobileMenu.addEventListener("click", () => {
      mobileMenu.classList.add("hidden")
    })
  }

  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener("click", function (e) {
      e.preventDefault()
      const target = document.querySelector(this.getAttribute("href"))
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" })
      }
    })
  })
})

// Store chart instances for download
const chartInstances = {}

function downloadChartAsPNG(chartId, filename) {
  const chart = chartInstances[chartId]
  if (!chart) return
  const canvas = chart.canvas
  // Creer un canvas temporaire avec fond sombre
  const tempCanvas = document.createElement('canvas')
  tempCanvas.width = canvas.width * 2
  tempCanvas.height = canvas.height * 2
  const tempCtx = tempCanvas.getContext('2d')
  tempCtx.scale(2, 2)
  tempCtx.fillStyle = '#18181b'
  tempCtx.fillRect(0, 0, canvas.width, canvas.height)
  tempCtx.drawImage(canvas, 0, 0)
  const link = document.createElement('a')
  link.download = `${filename}.png`
  link.href = tempCanvas.toDataURL('image/png', 1.0)
  link.click()
}

function downloadChartAsSVG(chartId, filename) {
  const chart = chartInstances[chartId]
  if (!chart) return
  const canvas = chart.canvas
  const imgData = canvas.toDataURL('image/png')
  const svgContent = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${canvas.width}" height="${canvas.height}">
  <rect width="100%" height="100%" fill="#18181b"/>
  <image xlink:href="${imgData}" width="${canvas.width}" height="${canvas.height}"/>
</svg>`
  const blob = new Blob([svgContent], { type: 'image/svg+xml' })
  const link = document.createElement('a')
  link.download = `${filename}.svg`
  link.href = URL.createObjectURL(blob)
  link.click()
  URL.revokeObjectURL(link.href)
}

function downloadAllChartsAsPNG() {
  Object.keys(chartInstances).forEach((id) => {
    downloadChartAsPNG(id, `autocompare-${id}`)
  })
}

function createCharts() {
  createPriceDistributionChart()
  createPowerDistributionChart()
  createFuelTypesChart()
  createBrandChart()
  createScatterChart()
  createPricePerformanceChart()
}

function createPriceDistributionChart() {
  const ctx = document.getElementById("priceChart")
  if (!ctx) return

  const prices = carsDatabase
    .map((car) => {
      const priceStr = car["Cars Prices"].replace(/[^0-9.-]+/g, "")
      return Number.parseFloat(priceStr) * 0.92 || 0
    })
    .filter((price) => price > 0 && price < 1000000)

  const priceRanges = [
    { label: "< 20k€", min: 0, max: 20000 },
    { label: "20k-50k€", min: 20000, max: 50000 },
    { label: "50k-100k€", min: 50000, max: 100000 },
    { label: "100k-200k€", min: 100000, max: 200000 },
    { label: "200k-500k€", min: 200000, max: 500000 },
    { label: "> 500k€", min: 500000, max: Number.POSITIVE_INFINITY },
  ]

  const data = priceRanges.map((range) => prices.filter((p) => p >= range.min && p < range.max).length)

  chartInstances['priceChart'] = new window.Chart(ctx, {
    type: "bar",
    data: {
      labels: priceRanges.map((r) => r.label),
      datasets: [
        {
          label: "Nombre de véhicules",
          data: data,
          backgroundColor: "rgba(249, 115, 22, 0.8)",
          borderColor: "rgba(249, 115, 22, 1)",
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: "#ffffff" } } },
      scales: {
        y: { beginAtZero: true, ticks: { color: "#a1a1aa" }, grid: { color: "rgba(255, 255, 255, 0.1)" } },
        x: { ticks: { color: "#a1a1aa" }, grid: { color: "rgba(255, 255, 255, 0.1)" } },
      },
    },
  })
}

function createPowerDistributionChart() {
  const ctx = document.getElementById("powerChart")
  if (!ctx) return

  const powers = carsDatabase
    .map((car) => Number.parseInt(car.HorsePower) || 0)
    .filter((power) => power > 0 && power < 2000)

  const powerRanges = [
    { label: "< 100 ch", min: 0, max: 100 },
    { label: "100-200 ch", min: 100, max: 200 },
    { label: "200-300 ch", min: 200, max: 300 },
    { label: "300-500 ch", min: 300, max: 500 },
    { label: "500-700 ch", min: 500, max: 700 },
    { label: "> 700 ch", min: 700, max: Number.POSITIVE_INFINITY },
  ]

  const data = powerRanges.map((range) => powers.filter((p) => p >= range.min && p < range.max).length)

  chartInstances['powerChart'] = new window.Chart(ctx, {
    type: "bar",
    data: {
      labels: powerRanges.map((r) => r.label),
      datasets: [
        {
          label: "Nombre de véhicules",
          data: data,
          backgroundColor: "rgba(249, 115, 22, 0.8)",
          borderColor: "rgba(249, 115, 22, 1)",
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: "#ffffff" } } },
      scales: {
        y: { beginAtZero: true, ticks: { color: "#a1a1aa" }, grid: { color: "rgba(255, 255, 255, 0.1)" } },
        x: { ticks: { color: "#a1a1aa" }, grid: { color: "rgba(255, 255, 255, 0.1)" } },
      },
    },
  })
}

function createFuelTypesChart() {
  const ctx = document.getElementById("fuelChart")
  if (!ctx) return

  const fuelTypes = {}
  carsDatabase.forEach((car) => {
    const fuel = car["Fuel Types"]
    fuelTypes[fuel] = (fuelTypes[fuel] || 0) + 1
  })

  const sortedFuels = Object.entries(fuelTypes).sort((a, b) => b[1] - a[1])

  chartInstances['fuelChart'] = new window.Chart(ctx, {
    type: "doughnut",
    data: {
      labels: sortedFuels.map((f) => f[0]),
      datasets: [
        {
          data: sortedFuels.map((f) => f[1]),
          backgroundColor: [
            "rgba(249, 115, 22, 0.8)",
            "rgba(234, 88, 12, 0.8)",
            "rgba(251, 146, 60, 0.8)",
            "rgba(253, 186, 116, 0.8)",
            "rgba(254, 215, 170, 0.8)",
            "rgba(255, 237, 213, 0.8)",
          ],
          borderColor: "#18181b",
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "right", labels: { color: "#ffffff", padding: 15 } } },
    },
  })
}

function createBrandChart() {
  const ctx = document.getElementById("brandChart")
  if (!ctx) return

  const brands = {}
  carsDatabase.forEach((car) => {
    const brand = car["Company Names"]
    brands[brand] = (brands[brand] || 0) + 1
  })

  const sortedBrands = Object.entries(brands)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)

  chartInstances['brandChart'] = new window.Chart(ctx, {
    type: "bar",
    data: {
      labels: sortedBrands.map((b) => b[0]),
      datasets: [
        {
          label: "Nombre de modèles",
          data: sortedBrands.map((b) => b[1]),
          backgroundColor: "rgba(249, 115, 22, 0.8)",
          borderColor: "rgba(249, 115, 22, 1)",
          borderWidth: 2,
        },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: "#ffffff" } } },
      scales: {
        x: { beginAtZero: true, ticks: { color: "#a1a1aa" }, grid: { color: "rgba(255, 255, 255, 0.1)" } },
        y: { ticks: { color: "#a1a1aa" }, grid: { color: "rgba(255, 255, 255, 0.1)" } },
      },
    },
  })
}

function createScatterChart() {
  const ctx = document.getElementById("scatterChart")
  if (!ctx) return

  const data = carsDatabase
    .map((car) => ({
      x: Number.parseInt(car.HorsePower) || 0,
      y: Number.parseInt(car["Total Speed"]) || 0,
      label: `${car["Company Names"]} ${car["Cars Names"]}`,
    }))
    .filter((d) => d.x > 0 && d.y > 0 && d.x < 2000 && d.y < 500)

  chartInstances['scatterChart'] = new window.Chart(ctx, {
    type: "scatter",
    data: {
      datasets: [
        {
          label: "Véhicules",
          data: data,
          backgroundColor: "rgba(249, 115, 22, 0.6)",
          borderColor: "rgba(249, 115, 22, 1)",
          pointRadius: 5,
          pointHoverRadius: 8,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: "#ffffff" } },
        tooltip: { callbacks: { label: (context) => `${context.parsed.x} ch, ${context.parsed.y} km/h` } },
      },
      scales: {
        x: {
          title: { display: true, text: "Puissance (ch)", color: "#ffffff" },
          ticks: { color: "#a1a1aa" },
          grid: { color: "rgba(255, 255, 255, 0.1)" },
        },
        y: {
          title: { display: true, text: "Vitesse max (km/h)", color: "#ffffff" },
          ticks: { color: "#a1a1aa" },
          grid: { color: "rgba(255, 255, 255, 0.1)" },
        },
      },
    },
  })
}

function createPricePerformanceChart() {
  const ctx = document.getElementById("pricePerformanceChart")
  if (!ctx) return

  const data = carsDatabase
    .map((car) => {
      const price = (Number.parseFloat(car["Cars Prices"].replace(/[^0-9.-]+/g, "")) || 0) * 0.92
      const perf = Number.parseFloat(car["Performance(0 - 100 )KM/H"].replace(/[^0-9.-]+/g, "").split(" ")[0]) || 0
      return { x: price, y: perf, label: `${car["Company Names"]} ${car["Cars Names"]}` }
    })
    .filter((d) => d.x > 0 && d.y > 0 && d.x < 1000000 && d.y < 20)

  chartInstances['pricePerformanceChart'] = new window.Chart(ctx, {
    type: "scatter",
    data: {
      datasets: [
        {
          label: "Véhicules",
          data: data,
          backgroundColor: "rgba(249, 115, 22, 0.6)",
          borderColor: "rgba(249, 115, 22, 1)",
          pointRadius: 5,
          pointHoverRadius: 8,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: "#ffffff" } },
        tooltip: {
          callbacks: { label: (context) => `${(context.parsed.x / 1000).toFixed(0)}k€, ${context.parsed.y}s` },
        },
      },
      scales: {
        x: {
          title: { display: true, text: "Prix (€)", color: "#ffffff" },
          ticks: { color: "#a1a1aa", callback: (value) => (value / 1000).toFixed(0) + "k€" },
          grid: { color: "rgba(255, 255, 255, 0.1)" },
        },
        y: {
          title: { display: true, text: "0-100 km/h (secondes)", color: "#ffffff" },
          reverse: true,
          ticks: { color: "#a1a1aa" },
          grid: { color: "rgba(255, 255, 255, 0.1)" },
        },
      },
    },
  })
}

function setupCarDetailView() {
  const closeButton = document.getElementById("closeCarDetailModal")
  if (closeButton) {
    closeButton.addEventListener("click", () => {
      document.getElementById("carDetailModal").classList.add("hidden")
    })
  }
}

function showCarDetail(car) {
  const modal = document.getElementById("carDetailModal")
  const title = document.getElementById("carDetailTitle")
  const content = document.getElementById("carDetailContent")

  title.textContent = `${car["Company Names"]} ${car["Cars Names"]}`

  const similarCars = carsDatabase
    .filter((c) => c["Company Names"] === car["Company Names"] && c["Cars Names"] !== car["Cars Names"])
    .slice(0, 4)

  const allCarsForComparison = [car, ...similarCars]

  const detailHTML = `
    <div class="grid md:grid-cols-2 gap-8 mb-8">
      <div class="space-y-6">
        <div class="aspect-video bg-zinc-800 rounded-xl overflow-hidden flex items-center justify-center" id="carDetailImage" data-car-brand="${car["Company Names"]}" data-car-model="${car["Cars Names"]}">
          <svg class="w-24 h-24 text-zinc-700 animate-pulse" fill="currentColor" viewBox="0 0 24 24">
            <path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/>
          </svg>
        </div>
        <div class="bg-zinc-800 rounded-xl p-6">
          <h4 class="text-xl font-bold mb-4 text-orange-500">Spécifications Principales</h4>
          <div class="space-y-3">
            <div class="flex justify-between border-b border-zinc-700 pb-2">
              <span class="text-zinc-400">Marque</span>
              <span class="font-semibold">${car["Company Names"]}</span>
            </div>
            <div class="flex justify-between border-b border-zinc-700 pb-2">
              <span class="text-zinc-400">Modèle</span>
              <span class="font-semibold">${car["Cars Names"]}</span>
            </div>
            <div class="flex justify-between border-b border-zinc-700 pb-2">
              <span class="text-zinc-400">Prix</span>
              <span class="font-semibold text-orange-500">${convertToEuro(car["Cars Prices"])}</span>
            </div>
            <div class="flex justify-between border-b border-zinc-700 pb-2">
              <span class="text-zinc-400">Moteur</span>
              <span class="font-semibold">${car.Engines}</span>
            </div>
            <div class="flex justify-between border-b border-zinc-700 pb-2">
              <span class="text-zinc-400">Type de carburant</span>
              <span class="font-semibold">${car["Fuel Types"]}</span>
            </div>
          </div>
        </div>
        <div class="bg-zinc-800 rounded-xl p-6">
          <h4 class="text-xl font-bold mb-4 text-orange-500">Performances</h4>
          <div class="grid grid-cols-2 gap-4">
            <div class="bg-zinc-900 rounded-lg p-4 text-center">
              <div class="text-3xl font-bold text-orange-500">${car.HorsePower}</div>
              <div class="text-sm text-zinc-400 mt-1">Puissance</div>
            </div>
            <div class="bg-zinc-900 rounded-lg p-4 text-center">
              <div class="text-3xl font-bold text-orange-500">${car["Total Speed"]}</div>
              <div class="text-sm text-zinc-400 mt-1">Vitesse Max</div>
            </div>
          </div>
        </div>
      </div>
      <div class="space-y-6">
        <div class="bg-zinc-800 rounded-xl p-6">
          <div class="flex items-center justify-between mb-4">
            <h4 class="text-xl font-bold text-orange-500">Comparaison de Puissance</h4>
            <div class="flex gap-2">
              <button onclick="downloadChartAsPNG('carDetailPowerChart', '${car["Company Names"]}-${car["Cars Names"]}-puissance')" class="px-3 py-1.5 bg-zinc-700 hover:bg-orange-500 text-white text-xs rounded-lg transition" title="Telecharger PNG">PNG</button>
              <button onclick="downloadChartAsSVG('carDetailPowerChart', '${car["Company Names"]}-${car["Cars Names"]}-puissance')" class="px-3 py-1.5 bg-zinc-700 hover:bg-orange-500 text-white text-xs rounded-lg transition" title="Telecharger SVG">SVG</button>
            </div>
          </div>
          <div class="h-64">
            <canvas id="carDetailPowerChart"></canvas>
          </div>
        </div>
      </div>
    </div>
  `

  content.innerHTML = detailHTML
  modal.classList.remove("hidden")

  // Load Wikipedia image for the detail modal
  const detailImageContainer = document.getElementById("carDetailImage")
  if (detailImageContainer) {
    getCarImage(car["Company Names"], car["Cars Names"]).then((imageUrl) => {
      if (imageUrl) {
        const img = document.createElement("img")
        img.src = imageUrl
        img.alt = `${car["Company Names"]} ${car["Cars Names"]}`
        img.style.width = "100%"
        img.style.height = "100%"
        img.style.objectFit = "cover"
        img.crossOrigin = "anonymous"
        img.onerror = () => {
          detailImageContainer.innerHTML = carSvgPlaceholder
        }
        detailImageContainer.innerHTML = ""
        detailImageContainer.appendChild(img)
      } else {
        detailImageContainer.innerHTML = carSvgPlaceholder
      }
    })
  }

  setTimeout(() => {
    createCarDetailCharts(allCarsForComparison, car)
  }, 100)
}

function createCarDetailCharts(cars, selectedCar) {
  const labels = cars.map((c) => c["Cars Names"])
  const selectedIndex = 0

  const powerCtx = document.getElementById("carDetailPowerChart")
  if (powerCtx) {
    const powers = cars.map((c) => Number.parseInt(c.HorsePower) || 0)
    const backgroundColors = cars.map((c, idx) => (idx === selectedIndex ? "#f97316" : "#52525b"))

    chartInstances['carDetailPowerChart'] = new window.Chart(powerCtx, {
      type: "bar",
      data: {
        labels: labels,
        datasets: [
          {
            label: "Puissance (HP)",
            data: powers,
            backgroundColor: backgroundColors,
            borderColor: backgroundColors,
            borderWidth: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, ticks: { color: "#a1a1aa" }, grid: { color: "#27272a" } },
          x: { ticks: { color: "#a1a1aa", maxRotation: 45, minRotation: 45 }, grid: { color: "#27272a" } },
        },
      },
    })
  }
}
