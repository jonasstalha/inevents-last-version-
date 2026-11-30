const getFiniteNumber = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const getNumericRating = (...values) => {
  for (const value of values) {
    const rating = getFiniteNumber(value);
    if (rating !== null && rating > 0 && rating <= 5) return rating;
  }
  return 0;
};

const getRatingCount = (...values) => {
  for (const value of values) {
    const count = getFiniteNumber(value);
    if (count !== null && count > 0) return Math.floor(count);
  }
  return 0;
};

const getStoredRating = (data = {}) => {
  const ratingCount = getRatingCount(
    data.ratingCount,
    data.reviewCount,
    data.reviewsCount,
    data.totalRaters,
    data.totalRatings,
  );
  const rating = getNumericRating(data.averageRating, data.avgRating, data.rating);
  const total = getFiniteNumber(data.totalRating) ?? getFiniteNumber(data.ratingTotal) ?? 0;
  const ratingFromTotal = ratingCount > 0 && total > 0
    ? total / ratingCount
    : 0;
  return {
    rating: getNumericRating(ratingFromTotal, rating),
    ratingCount,
  };
};

const getServiceRating = async (serviceRef, serviceData) => {
  const comments = await serviceRef.collection('comments').get();
  let totalRating = 0;
  let totalRaters = 0;
  comments.forEach((comment) => {
    const data = comment.data();
    const rating = getNumericRating(data.rating, data.stars, data.score);
    if (rating >= 1 && rating <= 5) {
      totalRating += rating;
      totalRaters += 1;
    }
  });

  const storedRating = getStoredRating(serviceData);
  const rating = totalRaters > 0
    ? totalRating / totalRaters
    : storedRating.rating;
  const ratingCount = totalRaters > 0 ? totalRaters : storedRating.ratingCount;
  return { rating, ratingCount, totalRating: rating * ratingCount };
};

const getArtistRating = async (firestore, userId, data) => {
  const services = await firestore.collection('users').doc(userId).collection('services').get();
  const serviceRatings = await Promise.all(services.docs.map((service) =>
    getServiceRating(service.ref, service.data() || {}),
  ));
  let totalRating = 0;
  let totalRaters = 0;
  for (const serviceRating of serviceRatings) {
    if (serviceRating.ratingCount > 0) {
      totalRating += serviceRating.rating * serviceRating.ratingCount;
      totalRaters += serviceRating.ratingCount;
    }
  }

  if (totalRaters > 0) {
    return { rating: totalRating / totalRaters, ratingCount: totalRaters };
  }
  return getStoredRating(data);
};

module.exports = {
  getArtistRating,
  getServiceRating,
  getStoredRating,
};
