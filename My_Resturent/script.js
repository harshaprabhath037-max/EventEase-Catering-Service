
function choosePackage(packageName) {
    document.getElementById("package").value = packageName;

    document.getElementById("booking").scrollIntoView({
        behavior: "smooth"
    });
}

const bookingForm = document.getElementById("bookingForm");

if (!bookingForm) {
    console.error("Booking form not found on this page.");
} else {
    bookingForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const bookingData = {
            name: document.getElementById("name").value,
            email: document.getElementById("email").value,
            phone: document.getElementById("phone").value,
            eventType: document.getElementById("eventType").value,
            date: document.getElementById("date").value,
            guests: document.getElementById("guests").value,
            package: document.getElementById("package").value,
            message: document.getElementById("message").value
        };

        try {
            const response = await fetch("/booking", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(bookingData)
            });

            const result = await response.json();

            if (!response.ok) {
                alert(result.message || "Could not save the booking.");
                console.error("Booking request failed:", response.status, result);
                return;
            }

            alert(result.message || "Booking saved successfully!");
            bookingForm.reset();

        } catch (error) {
            alert("Could not contact the server. Check that it is running.");
            console.error("Booking submission error:", error);
        }
    });
}
